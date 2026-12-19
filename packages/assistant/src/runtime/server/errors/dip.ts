/** A DIP API call failed. `status` 0 = network or timeout. */
export class DipError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'DipError';
        this.status = status;
    }
}
