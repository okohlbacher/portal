export enum PermissionName {
    MTB_QUERY_SUBMIT = 'mtb_query_submit',
    MTB_RESULT_SUMMARY_READ = 'mtb_result_summary_read',
    RD_QUERY_SUBMIT = 'rd_query_submit',
    RD_RESULT_SUMMARY_READ = 'rd_result_summary_read',
    MTB_PATIENT_RECORD_READ = 'mtb_patient_record_read',
    MTB_PATIENT_DIRECTORY_READ = 'mtb_patient_directory_read',
    MTB_SIMILARITY_SEARCH = 'mtb_similarity_search',
    RD_PATIENT_RECORD_READ = 'rd_patient_record_read',
    RD_PATIENT_DIRECTORY_READ = 'rd_patient_directory_read',
    RD_SIMILARITY_SEARCH = 'rd_similarity_search',
}

/** Server routes of the module. Outside `/api/` and `/auth/`, which the reference nginx sends elsewhere. */
export enum AssistantRoute {
    CHAT = '/assistant-api/chat',
    FEEDBACK = '/assistant-api/feedback',
}

export const MESSAGE_MAX_LENGTH = 2000;
