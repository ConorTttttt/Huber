use hdi::prelude::*;

#[derive(Debug, Serialize, Deserialize, SerializedBytes)]
pub struct Market {
    pub authority: Vec<u8>,
}

pub fn authority() -> ExternResult<AgentPubKey> {
    let m = Market::try_from(dna_info()?.modifiers.properties).map_err(|e| wasm_error!(e))?;
    AgentPubKey::try_from_raw_39(m.authority).map_err(|_| wasm_error!("bad authority"))
}

#[hdk_entry_helper]
#[derive(Clone, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Policy {
    pub version: u8,
}

#[hdk_entry_helper]
#[derive(Clone, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Terms {
    pub version: u8,
    pub policy: ActionHash,
    pub request: u32,
    pub passenger: AgentPubKey,
    pub driver: AgentPubKey,
    pub fare_minor: u32,
    pub private_note: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Receipt {
    pub epoch: u32,
    pub expires: i64,
    pub signature: Signature,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Agreement {
    pub terms: Terms,
    pub passenger: Option<Signature>,
    pub driver: Option<Signature>,
    pub receipt: Receipt,
}

#[hdk_entry_helper]
#[derive(Clone, PartialEq)]
pub struct Evidence {
    pub salt: Vec<u8>,
    pub agreement: Agreement,
    pub completion: Option<Signature>,
}

#[derive(Serialize, Deserialize)]
#[hdk_entry_types]
#[unit_enum(UnitEntryTypes)]
// HDI derives conversions for the concrete entry helpers. Keep these two payloads inline.
#[allow(clippy::large_enum_variant)]
pub enum EntryTypes {
    Policy(Policy),
    #[entry_type(visibility = "private")]
    Evidence(Evidence),
}

// Private payloads cannot be checked by remote validators.
#[hdk_extern]
pub fn validate(op: Op) -> ExternResult<ValidateCallbackResult> {
    use ValidateCallbackResult::*;
    match op.flattened::<EntryTypes, ()>()? {
        FlatOp::CreateEntry(OpEntry::CreateEntry { app_entry, action })
        | FlatOp::CreateRecord(OpRecord::CreateEntry { app_entry, action }) => {
            let a: Action = action.into();
            match app_entry {
                EntryTypes::Policy(p) if p.version != 1 || *a.author() != authority()? => {
                    Ok(Invalid("invalid policy author or version".into()))
                }
                _ => Ok(Valid),
            }
        }
        FlatOp::CreateEntry(OpEntry::UpdateEntry { .. })
        | FlatOp::CreateRecord(
            OpRecord::UpdateEntry { .. } | OpRecord::UpdatePrivateEntry { .. },
        )
        | FlatOp::Update(OpUpdate::Entry { .. } | OpUpdate::PrivateEntry { .. }) => {
            Ok(Invalid("immutable".into()))
        }
        FlatOp::Delete(OpDelete { action })
        | FlatOp::CreateRecord(OpRecord::DeleteEntry { action }) => {
            let original = must_get_action(action.deletes_address.clone())?;
            if matches!(original.action().entry_type(), Some(EntryType::App(_))) {
                return Ok(Invalid("immutable".into()));
            }
            Ok(Valid)
        }
        _ => Ok(Valid),
    }
}
