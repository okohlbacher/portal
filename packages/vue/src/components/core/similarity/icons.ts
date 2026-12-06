const icons : Readonly<Record<string, string>> = Object.freeze({
    diagnosis: 'fa6-solid:stethoscope',
    dna: 'fa6-solid:dna',
    biomarker: 'fa6-solid:flask',
    therapy: 'fa6-solid:pills',
    clinical: 'fa6-solid:user',
    phenotype: 'fa6-solid:user-injured',
});
export function similarityIcon(key : string) : string {
    return icons[key] ?? 'fa6-solid:circle';
}
