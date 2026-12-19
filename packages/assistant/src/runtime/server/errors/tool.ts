/** A tool refused the arguments; the message goes back to the model as `{ "error": message }`. */
export class ToolError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ToolError';
    }
}
