import type { ITool, IToolOptions } from '../types';
import { createCannotAnswerTool } from './cannot-answer';
import { createDescribeDataTool } from './describe-data';
import { createGetViewTool } from './get-view';
import { createLookupCodeTool } from './lookup-code';
import { createFindPatientTool, createPatientRecordTool, createSimilarPatientsTool } from './patients';
import { createRunQueryTool } from './run-query';

export function createTools(options: IToolOptions = {}): ITool[] {
    const tools = [
        createDescribeDataTool(options.careAvailable || options.care),
        createLookupCodeTool(),
        createRunQueryTool(),
        createGetViewTool(),
    ];

    if (options.care) {
        tools.push(createFindPatientTool(), createPatientRecordTool());

        if (options.similarity) {
            tools.push(createSimilarPatientsTool());
        }
    }

    tools.push(createCannotAnswerTool(options.care));

    return tools;
}
