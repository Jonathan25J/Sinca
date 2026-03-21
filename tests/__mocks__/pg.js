/**
 * Manual Jest mock for the `pg` package.
 *
 * A single `mockClient` is shared within each Jest worker (each test file gets
 * its own isolated module registry, so there is no cross-file bleed).  Tests
 * can obtain a reference with:
 *
 *   const { _mockClient: mockClient } = require('pg');
 *
 * and then call `mockClient.query.mockReset()` in `beforeEach`.
 */
const mockClient = {
    query:   jest.fn(),
    release: jest.fn(),
};

const Pool = jest.fn().mockImplementation(() => ({
    connect:     jest.fn().mockResolvedValue(mockClient),
    _mockClient: mockClient,
}));

module.exports = { Pool, _mockClient: mockClient };
