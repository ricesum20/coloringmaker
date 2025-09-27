export enum AppStep {
    THEME_INPUT,
    DESCRIPTION_EDIT,
    IMAGE_GENERATION,
    IMAGE_READY,
    WORKSHEET_PREVIEW,
}

export interface Worksheet {
    id: string;
    theme: string;
    description: string;
    imageUrl: string;
    titleSize: number;
    descriptionSize: number;
    imageHeight: number;
}