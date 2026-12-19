import type { ITool } from '../types';
import { createCannotAnswerTool } from './cannot-answer';
import { createDescribeDataTool } from './describe-data';
import { createGetViewTool } from './get-view';
import { createLookupCodeTool } from './lookup-code';
import { createRunQueryTool } from './run-query';

export function createTools(): ITool[] {
    return [
        createDescribeDataTool(),
        createLookupCodeTool(),
        createRunQueryTool(),
        createGetViewTool(),
        createCannotAnswerTool(),
    ];
}
