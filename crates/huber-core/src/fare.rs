//! All charges are non-negative minor units. Round each component half up.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub type MarketplaceId = u64;
pub type AccountingAllianceId = u64;
pub type PriceSheetId = u64;
pub type PriceSheetVersion = u64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaymentUnit {
    pub index: u16,
    pub decimals: u8,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ServiceUnit {
    pub index: u16,
    /// Metres or seconds per billing unit, depending on the rate.
    pub size: u32,
    pub rate: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct PriceSheet {
    pub market: MarketplaceId,
    pub alliance: AccountingAllianceId,
    pub id: PriceSheetId,
    pub version: PriceSheetVersion,
    pub payment: PaymentUnit,
    pub distance: ServiceUnit,
    pub travel: ServiceUnit,
    pub waiting: ServiceUnit,
    pub base: u32,
    pub minimum: u32,
    pub fee_bps: u16,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct MeteredService {
    pub metres: u32,
    pub travel_seconds: u32,
    pub billable_wait_seconds: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FareBreakdown {
    pub driver: u64,
    pub cooperative: u64,
    pub total: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FareQuote {
    pub sheet: PriceSheet,
    pub estimate: MeteredService,
    pub fare: FareBreakdown,
}

#[derive(Debug, PartialEq)]
pub enum FareError {
    InvalidSheet,
    Overflow,
}

impl PriceSheet {
    pub fn quote(self, estimate: MeteredService) -> Result<FareQuote, FareError> {
        let units = [self.distance, self.travel, self.waiting];
        if self.payment.decimals > 18
            || self.fee_bps > 10_000
            || units
                .iter()
                .any(|u| u.size == 0 || u.index == self.payment.index)
            || self.distance.index == self.travel.index
            || self.distance.index == self.waiting.index
            || (self.travel.index == self.waiting.index && self.travel.size != self.waiting.size)
        {
            return Err(FareError::InvalidSheet);
        }
        // Three u32 products and the basis-point multiplier fit in u128.
        let quantities = [
            estimate.metres,
            estimate.travel_seconds,
            estimate.billable_wait_seconds,
        ];
        let mut subtotal = u128::from(self.base);
        for (u, quantity) in units.into_iter().zip(quantities) {
            let size = u128::from(u.size);
            subtotal += (u128::from(quantity) * u128::from(u.rate) + size / 2) / size;
        }
        let driver = subtotal.max(u128::from(self.minimum));
        let cooperative = (driver * u128::from(self.fee_bps) + 5000) / 10000;
        let total = u64::try_from(driver + cooperative).map_err(|_| FareError::Overflow)?;
        Ok(FareQuote {
            sheet: self,
            estimate,
            fare: FareBreakdown {
                driver: driver as u64,
                cooperative: cooperative as u64,
                total,
            },
        })
    }
}

impl PaymentUnit {
    /// Proposed Unyt payment component only. No service indexes or signed inputs.
    pub fn unit_map(self, minor: u64) -> Result<BTreeMap<String, String>, FareError> {
        if self.decimals > 18 {
            return Err(FareError::InvalidSheet);
        }
        let scale = 10u64.pow(self.decimals.into());
        let amount = if scale == 1 {
            minor.to_string()
        } else {
            format!(
                "{}.{:0width$}",
                minor / scale,
                minor % scale,
                width = self.decimals as usize
            )
        };
        Ok(BTreeMap::from([(self.index.to_string(), amount)]))
    }
}
