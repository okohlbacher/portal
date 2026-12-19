import type { ModelErrorKind } from '../types';

export class ModelError extends Error {
    readonly kind: ModelErrorKind;

    constructor(kind: ModelErrorKind, message: string) {
        super(message);
        this.name = 'ModelError';
        this.kind = kind;
    }
}
