jest.mock('discord.js', () => ({
  EmbedBuilder: jest.fn().mockImplementation(() => ({
    setColor: jest.fn().mockReturnThis(),
    setDescription: jest.fn().mockReturnThis(),
  })),
}));
jest.mock('../../../database/management/services/keypairService');
jest.mock('../../../database/management/services/keymappingService');
jest.mock('../../../utils/provisioning/ConstantProvisioning', () => ({
  UUID_RE: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
}));

const keypairService = require('../../../database/management/services/keypairService');
const keymappingService = require('../../../database/management/services/keymappingService');
const commandValidationHelper = require('../../../utils/helpers/CommandValidationHelper');
const i18n = require('../../../utils/services/I18nService');

const VALID_UUID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_ID = 'user-123';

function makeInteraction() {
  return {
    editReply: jest.fn().mockResolvedValue(undefined),
  };
}

beforeEach(() => jest.clearAllMocks());

describe('CommandValidationHelper', () => {
  describe('validateNameOrId', () => {
    it('returns true when only name is provided', async () => {
      const interaction = makeInteraction();
      const result = await commandValidationHelper.validateNameOrId(interaction, 'myname', null);
      expect(result).toBe(true);
      expect(interaction.editReply).not.toHaveBeenCalled();
    });

    it('returns true when only id is provided', async () => {
      const interaction = makeInteraction();
      const result = await commandValidationHelper.validateNameOrId(interaction, null, 'some-id');
      expect(result).toBe(true);
      expect(interaction.editReply).not.toHaveBeenCalled();
    });

    it('returns false and replies when neither name nor id is provided', async () => {
      const interaction = makeInteraction();
      const result = await commandValidationHelper.validateNameOrId(interaction, null, null);
      expect(result).toBe(false);
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
      const callArg = interaction.editReply.mock.calls[0][0];
      expect(callArg).toHaveProperty('embeds');
      expect(callArg.embeds[0].setDescription).toHaveBeenCalledWith(i18n.t('validation.provideNameOrId'));
    });

    it('returns false and replies when both name and id are provided', async () => {
      const interaction = makeInteraction();
      const result = await commandValidationHelper.validateNameOrId(interaction, 'myname', 'some-id');
      expect(result).toBe(false);
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
      const callArg = interaction.editReply.mock.calls[0][0];
      expect(callArg).toHaveProperty('embeds');
      expect(callArg.embeds[0].setDescription).toHaveBeenCalledWith(i18n.t('validation.provideOnlyNameOrId'));
    });

    it('returns true when name is an empty string but id is provided', async () => {
      const interaction = makeInteraction();
      // Empty string is falsy, treated as "no name provided"
      const result = await commandValidationHelper.validateNameOrId(interaction, '', 'some-id');
      expect(result).toBe(true);
    });
  });

  describe('resolveSenderKeypair', () => {
    it('resolves by UUID when UUID is valid and owned by user', async () => {
      const interaction = makeInteraction();
      const kp = { id: VALID_UUID, user_id: USER_ID, name: 'mykey' };
      keypairService.getKeypairById = jest.fn().mockResolvedValue(kp);

      const result = await commandValidationHelper.resolveSenderKeypair(interaction, USER_ID, VALID_UUID);

      expect(result).toBe(kp);
      expect(interaction.editReply).not.toHaveBeenCalled();
    });

    it('returns null when UUID not found', async () => {
      const interaction = makeInteraction();
      keypairService.getKeypairById = jest.fn().mockResolvedValue(null);

      const result = await commandValidationHelper.resolveSenderKeypair(interaction, USER_ID, VALID_UUID);

      expect(result).toBeNull();
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
    });

    it('returns null when UUID belongs to another user', async () => {
      const interaction = makeInteraction();
      keypairService.getKeypairById = jest.fn().mockResolvedValue({ id: VALID_UUID, user_id: 'other' });

      const result = await commandValidationHelper.resolveSenderKeypair(interaction, USER_ID, VALID_UUID);

      expect(result).toBeNull();
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
    });

    it('resolves by name when input is not a UUID', async () => {
      const interaction = makeInteraction();
      const kp = { id: VALID_UUID, user_id: USER_ID, name: 'mykey' };
      keypairService.getKeypairByName = jest.fn().mockResolvedValue(kp);

      const result = await commandValidationHelper.resolveSenderKeypair(interaction, USER_ID, 'mykey');

      expect(result).toBe(kp);
      expect(keypairService.getKeypairByName).toHaveBeenCalledWith(USER_ID, 'mykey');
    });

    it('returns null when name not found', async () => {
      const interaction = makeInteraction();
      keypairService.getKeypairByName = jest.fn().mockResolvedValue(null);

      const result = await commandValidationHelper.resolveSenderKeypair(interaction, USER_ID, 'badkey');

      expect(result).toBeNull();
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
    });
  });

  describe('resolveReceiverForMapping', () => {
    it('resolves by UUID when keypair exists and belongs to another user', async () => {
      const interaction = makeInteraction();
      const kp = { id: VALID_UUID, user_id: 'other-user' };
      keypairService.getKeypairById = jest.fn().mockResolvedValue(kp);

      const result = await commandValidationHelper.resolveReceiverForMapping(interaction, USER_ID, VALID_UUID);

      expect(result).toEqual({ keypairId: VALID_UUID, keymappingId: null });
    });

    it('returns null when UUID not found', async () => {
      const interaction = makeInteraction();
      keypairService.getKeypairById = jest.fn().mockResolvedValue(null);

      const result = await commandValidationHelper.resolveReceiverForMapping(interaction, USER_ID, VALID_UUID);

      expect(result).toBeNull();
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
    });

    it('returns null when receiver is own keypair', async () => {
      const interaction = makeInteraction();
      keypairService.getKeypairById = jest.fn().mockResolvedValue({ id: VALID_UUID, user_id: USER_ID });

      const result = await commandValidationHelper.resolveReceiverForMapping(interaction, USER_ID, VALID_UUID);

      expect(result).toBeNull();
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
    });

    it('resolves by keymapping name', async () => {
      const interaction = makeInteraction();
      keymappingService.getKeymappingByName = jest.fn().mockResolvedValue({ id: 'km-1', keypair_id: VALID_UUID });

      const result = await commandValidationHelper.resolveReceiverForMapping(interaction, USER_ID, 'alice');

      expect(result).toEqual({ keypairId: VALID_UUID, keymappingId: 'km-1' });
    });

    it('returns null when keymapping name not found', async () => {
      const interaction = makeInteraction();
      keymappingService.getKeymappingByName = jest.fn().mockResolvedValue(null);

      const result = await commandValidationHelper.resolveReceiverForMapping(interaction, USER_ID, 'unknown');

      expect(result).toBeNull();
      expect(interaction.editReply).toHaveBeenCalledTimes(1);
    });
  });
});
