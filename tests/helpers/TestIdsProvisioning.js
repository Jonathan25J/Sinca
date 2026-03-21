/**
 * Pre-defined valid Discord snowflake IDs and UUIDs shared across database
 * service test suites. Centralises fixture constants so they do not need to
 * be redefined in every test file.
 */
class TestIdsProvisioning {

    // Discord snowflake IDs (18 decimal digits)
    USER_ID       = '123456789012345678';
    OTHER_USER_ID = '987654321098765432';
    IMPORTER_ID   = '444444444444444444';
    CH_ID_1       = '555555555555555555';
    CH_ID_2       = '666666666666666666';

    // Keypair UUIDs
    KP_ID_1      = '00000000-0000-0000-0000-000000000001';
    KP_ID_2      = '00000000-0000-0000-0000-000000000002';
    KP_ID_3      = '00000000-0000-0000-0000-000000000003';
    KP_ID_5      = '00000000-0000-0000-0000-000000000005';
    KP_SHARED    = '00000000-0000-0000-0000-000000000099';
    SENDER_ID    = '00000000-0000-0000-0000-000000000030';
    RECIPIENT_ID = '00000000-0000-0000-0000-000000000031';

    // Keymapping UUIDs
    KM_ID_1 = '00000000-0000-0000-0000-000000000010';
    KM_ID_2 = '00000000-0000-0000-0000-000000000011';

    // Channelmapping UUIDs
    CM_ID_1 = '00000000-0000-0000-0000-000000000020';
    CM_ID_2 = '00000000-0000-0000-0000-000000000021';
}

module.exports = new TestIdsProvisioning();
