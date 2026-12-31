//! holochain-moq, unmodified, carrying the same envelopes. The driver is the QUIC server and the
//! rider dials it, because that is the only direction this crate supports. There is no relay.
use anyhow::{Context, Result};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use bytes::Bytes;
use ed25519_dalek::{Signer, SigningKey};
use holochain_moq_protocol::{SessionId, TransportIdentity, signing_payload};
use holochain_moq_realtime::{
    AccessControl, AccessPolicy, AdmissionIdentity, MoqLivePublication, MoqSubscribeNode, MoqSubscription,
    Publication, SubscribeTransport, Subscription, certs, quic_transport::PreAdmissionLimits,
};
use std::{net::SocketAddr, sync::Arc, time::Duration};

const NAMESPACE: &str = "rt01";
const TRACK: &str = "latest";

/// The text form of a Holochain agent key. The last four bytes are a DHT location that only
/// Holochain reads.
pub fn agent(key: &SigningKey) -> String {
    let raw = [&[0x84, 0x20, 0x24][..], key.verifying_key().as_bytes(), &[0; 4]].concat();
    format!("u{}", URL_SAFE_NO_PAD.encode(raw))
}

/// What a rider needs to dial a driver. Huber would deliver this privately, never through a DHT.
#[derive(Clone)]
pub struct Invite {
    pub addr: SocketAddr,
    pub certificate: TransportIdentity,
    pub session: SessionId,
}

pub struct Driver {
    publication: MoqLivePublication,
    pub access: AccessControl,
    pub invite: Invite,
}

impl Driver {
    pub fn start(
        addr: SocketAddr,
        driver: &SigningKey,
        rider: &SigningKey,
        max_age: Duration,
    ) -> Result<Self> {
        let session = SessionId(uuid::Uuid::from_bytes(crate::random()));
        let dir = std::env::temp_dir().join(format!("rt01-{}", session.0));
        let (cert, key, certificate) = certs::generate_localhost_cert_with_identity(&dir)?;
        let access = AccessControl::new(session, agent(driver), AccessPolicy::private([agent(rider)]))
            .with_max_admission_age(max_age);
        let publication = MoqLivePublication::bind_configured(
            addr,
            &cert,
            &key,
            NAMESPACE,
            TRACK,
            Default::default(),
            Some(access.clone()),
            PreAdmissionLimits::default(),
        );
        std::fs::remove_dir_all(&dir)?;
        let publication = publication?;
        let invite = Invite { addr: publication.local_addr(), certificate, session };
        Ok(Self { publication, access, invite })
    }

    pub async fn send(&mut self, envelope: Vec<u8>) -> Result<()> {
        self.publication.send(Bytes::from(envelope)).await
    }
}

pub struct Rider {
    _node: MoqSubscribeNode,
    subscription: MoqSubscription,
}

impl Rider {
    /// `Ok` does not mean admitted: a refusal shows at the first `recv`.
    pub async fn connect(invite: &Invite, key: SigningKey) -> Result<Self> {
        let me = agent(&key);
        let signer_agent = me.clone();
        let identity = AdmissionIdentity::new(
            me,
            Arc::new(move |session, challenge| {
                let payload = signing_payload(session, &challenge, &key.verifying_key());
                let signed = (signer_agent.clone(), key.sign(&payload).to_bytes());
                Box::pin(async move { Ok(signed) })
            }),
        );
        let url = format!("https://{}", invite.addr).parse()?;
        let mut node = MoqSubscribeNode::new_with_pinned_identity(url, NAMESPACE, invite.certificate)?
            .with_admission_proof(invite.session, identity);
        node.connect().await?;
        let subscription = node.subscribe(TRACK).await?;
        Ok(Self { _node: node, subscription })
    }

    pub async fn recv(&mut self) -> Result<Vec<u8>> {
        Ok(self.subscription.recv().await?.context("ended")?.to_vec())
    }
}
