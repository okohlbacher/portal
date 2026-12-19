import type { IModelRequest, ModelDecision } from '../types';

/** A script entry: a fixed decision, or a function computing one from the request. */
export type FakeProviderScript = (ModelDecision | ((request: IModelRequest) => ModelDecision))[];
