import { RelayerDatabase } from "../types/db.types.js";
import { WithdrawalPayload } from "../interfaces/relayer/request.js";
/**
 * Class representing an SQLite database for managing relayer requests.
 */
export declare class SqliteDatabase implements RelayerDatabase {
    /** Path to the SQLite database file. */
    readonly dbPath: string;
    /** Indicates whether the database has been initialized. */
    private _initialized;
    /** Database connection instance. */
    private db;
    /** SQL statement for creating the requests table. */
    private createTableRequest;
    /**
     * Initializes the database with the given path.
     */
    constructor();
    /**
     * Getter for the database initialization status.
     *
     * @returns {boolean} - Whether the database is initialized.
     */
    get initialized(): boolean;
    /**
     * Initializes the database connection and creates necessary tables.
     *
     * @returns {Promise<void>} - A promise that resolves when initialization is complete.
     */
    init(): Promise<void>;
    /**
     * Inserts a new request record into the database.
     *
     * @param {string} requestId - Unique ID for the request.
     * @param {number} timestamp - Timestamp of the request.
     * @param {WithdrawalPayload} req - The withdrawal payload associated with the request.
     * @returns {Promise<void>} - A promise that resolves when the request is stored.
     */
    createNewRequest(requestId: string, timestamp: number, req: WithdrawalPayload): Promise<void>;
    /**
     * Updates a request record with broadcast status and transaction hash.
     *
     * @param {string} requestId - The ID of the request.
     * @param {string} txHash - The transaction hash.
     * @returns {Promise<void>} - A promise that resolves when the update is complete.
     */
    updateBroadcastedRequest(requestId: string, txHash: string): Promise<void>;
    /**
     * Updates a request record with failed status and error message.
     *
     * @param {string} requestId - The ID of the request.
     * @param {string} errorMessage - The error message.
     * @returns {Promise<void>} - A promise that resolves when the update is complete.
     */
    updateFailedRequest(requestId: string, errorMessage: string): Promise<void>;
}
//# sourceMappingURL=sqlite.provider.d.ts.map