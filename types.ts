export enum AppStep {
    API_CONFIGURATION,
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

export interface ApiConfig {
    textApiType: 'claude' | 'openai';
    textApiKey: string;
    imageApiType: 'openai' | 'stability' | 'replicate';
    imageApiKey: string;
}