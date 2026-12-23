# Evidence and device recovery

A participant has three independent recovery problems. The device TLS key authorizes a service, Lair controls the Holochain signing identity, and SQLCipher protects evidence. Recovering one conveys neither of the others.

## Offline evidence procedure

Stop the participant first and keep other writers off its files. Run the following from int02 using the vault virtual environment. Paths are illustrative. Use independent protected storage for the archive and the recovery credential, both outside served directories and the source device.

```sh
umask 077
cell="$SEC01_HOME/2/cell"
python sec01/recovery.py backup "$cell" "$archive" "$credential"
python sec01/recovery.py rotate "$cell"
mkdir -m700 "$empty_destination"
python sec01/recovery.py restore "$empty_destination" "$archive" "$credential"
```

Use fresh output names. The tool exports the fixed evidence database under a fresh 256-bit SQLCipher key. It compares every row after reopening, checks SQLite integrity and keeps the archive SHA-256 digest with the recovery key in a separate trusted file. Possession of that file authorizes decryption. It must be protected against reading and modification. A different directory on the same device is insufficient for real recovery. If both files can be replaced, a digest offers no independent authenticity or freshness guarantee. A missing or damaged credential blocks recovery. Wrong-key tests deliberately elicit SQLCipher HMAC errors.

Rotation writes a new key and database beside the old generation, verifies them, syncs the files and publishes one current pointer via rename and directory sync. Interruption before publication leaves the prior generation selected. After interruption, preserve the directory and verify the selected generation before resuming. Orphans can contain usable old keys. Recovery writes only to an empty directory. Do not overwrite or merge evidence into an active cell. Reopen recovered evidence offline and independently verify canonical terms, party signatures, authority seal and expected reservation against trusted historical keys. On a surviving participant the normal reconciliation path re-verifies the sealed evidence and compares duplicate writes. A recovered file alone cannot enroll a device or restore an agent.

## Custody and retention gates

The development provider reads an owner-only file. A future key provider should expose create, unwrap after local authorization, stage replacement, commit generation and retire by opaque handle. Android Keystore or iOS Keychain can protect a wrapping credential. A device-bound non-exportable key alone is inadequate for remote recovery. A separate, independently authorized recovery envelope is needed. Choose platform-supported authenticated wrapping and test biometric reset, lock state, uninstall, migration and backup policy on physical devices. No mobile hardware or key wrapping is claimed here.

Inventory historical backups separately. Retiring a live key does not prevent reading old snapshots with a retained credential. Keep evidence only for an agreed dispute and safety retention period, restrict access while disputed and expire superseded backups and logs when permitted. This demo has no automatic deletion service. Private chain markers and public action metadata may outlive every device file. No secure erasure is guaranteed.
