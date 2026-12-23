//! INT02 publishes no application payload. Only the author can verify the body.
use hdi::prelude::*;
#[derive(Debug, Serialize, Deserialize, SerializedBytes)]
pub struct Trust {
    pub authority: Vec<u8>,
}

#[hdk_entry_helper]
#[derive(Clone)]
pub struct LocalCopy {
    pub salt: Vec<u8>,
    pub record: String,
}

#[hdk_entry_types]
#[unit_enum(UnitEntryTypes)]
pub enum EntryTypes {
    #[entry_type(visibility = "private")]
    Copy(LocalCopy),
}
#[hdk_extern]
pub fn validate(op: Op) -> ExternResult<ValidateCallbackResult> {
    use ValidateCallbackResult::*;
    match op.flattened::<EntryTypes, ()>()? {
        FlatOp::CreateRecord(OpRecord::UpdatePrivateEntry { .. })
        | FlatOp::Update(OpUpdate::PrivateEntry { .. }) => Ok(Invalid("append only".into())),
        FlatOp::Delete(OpDelete { action })
        | FlatOp::CreateRecord(OpRecord::DeleteEntry { action }) => {
            let old = must_get_action(action.deletes_address.clone())?;
            if matches!(old.action().entry_type(), Some(EntryType::App(_))) {
                Ok(Invalid("append only".into()))
            } else {
                Ok(Valid)
            }
        }
        _ => Ok(Valid),
    }
}
