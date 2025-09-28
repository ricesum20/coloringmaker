import { ApiConfig } from '../types';

// Claude API
import Anthropic from '@anthropic-ai/sdk';

// OpenAI API types
interface OpenAIMessage {
    role: 'user' | 'assistant' | 'system';
    content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
}

interface OpenAIResponse {
    choices: Array<{
        message: {
            content: string;
        };
    }>;
}

interface OpenAIImageResponse {
    data: Array<{
        url: string;
        b64_json?: string;
    }>;
}

// Text generation function
export async function generateDescription(theme: string, config: ApiConfig): Promise<string> {
    const prompt = `'${theme}'라는 주제에 대해 7~9세 아이들이 이해하기 쉽게 간단한 설명체 (~는 ~입니다)로 300자 내외의 설명글을 한국어로 작성해줘. 대화체는 사용하지 마.`;

    try {
        if (config.textApiType === 'claude') {
            const anthropic = new Anthropic({
                apiKey: config.textApiKey,
                dangerouslyAllowBrowser: true
            });

            const response = await anthropic.messages.create({
                model: 'claude-3-haiku-20240307',
                max_tokens: 500,
                messages: [
                    {
                        role: 'user',
                        content: prompt
                    }
                ]
            });

            return response.content[0].type === 'text' ? response.content[0].text.trim() : '';
        } else if (config.textApiType === 'openai') {
            const response = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.textApiKey}`
                },
                body: JSON.stringify({
                    model: 'gpt-3.5-turbo',
                    messages: [
                        {
                            role: 'user',
                            content: prompt
                        }
                    ],
                    max_tokens: 500
                })
            });

            if (!response.ok) {
                throw new Error(`OpenAI API error: ${response.statusText}`);
            }

            const data: OpenAIResponse = await response.json();
            return data.choices[0]?.message?.content?.trim() || '';
        }
    } catch (error) {
        console.error("Error generating description:", error);
        throw new Error("Failed to generate description from AI API.");
    }

    return '';
}

// Image generation function
export async function generateColoringImage(
    theme: string,
    description: string,
    config: ApiConfig,
    userRequest?: string
): Promise<string> {
    const prompt = `Create a simple black and white coloring book page for a young child (around 7 years old).

**Subject:**
- The main theme is: "${theme}".
- The scene should also reflect this description: "${description}".
${userRequest ? `- A user has a specific request to modify the image: "${userRequest}". Please prioritize this request.` : ''}

**Art Style Requirements:**
- **Style:** A whimsical and charming cartoon style.
- **Lines:** Use thick, bold, clean, and solid outlines.
- **Shading:** Do not use any shading, gradients, or complex textures. The image should be pure line art.
- **Details:** Keep details to a minimum. Create large, simple areas that are easy for a child to color in.
- **Composition:** The main subject should be centered and clear.
- **Mood:** The overall feeling must be friendly, joyful, and cute. Avoid anything scary or realistic.

**CRITICAL RULE:**
- **The image must NOT contain any text, letters, words, or numbers.** This is the most important rule. The image must be purely visual.`;

    try {
        if (config.imageApiType === 'openai') {
            const response = await fetch('https://api.openai.com/v1/images/generations', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.imageApiKey}`
                },
                body: JSON.stringify({
                    model: 'dall-e-3',
                    prompt: prompt,
                    n: 1,
                    size: '1024x1024',
                    response_format: 'b64_json'
                })
            });

            if (!response.ok) {
                throw new Error(`OpenAI Image API error: ${response.statusText}`);
            }

            const data: OpenAIImageResponse = await response.json();
            if (data.data && data.data[0] && data.data[0].b64_json) {
                return `data:image/png;base64,${data.data[0].b64_json}`;
            } else {
                throw new Error("No image data received from OpenAI API");
            }
        } else if (config.imageApiType === 'stability') {
            const response = await fetch('https://api.stability.ai/v1/generation/stable-diffusion-xl-1024-v1-0/text-to-image', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.imageApiKey}`
                },
                body: JSON.stringify({
                    text_prompts: [
                        {
                            text: prompt,
                            weight: 1
                        }
                    ],
                    cfg_scale: 7,
                    height: 1024,
                    width: 1024,
                    samples: 1,
                    steps: 30
                })
            });

            if (!response.ok) {
                throw new Error(`Stability AI API error: ${response.statusText}`);
            }

            const data = await response.json();
            if (data.artifacts && data.artifacts[0] && data.artifacts[0].base64) {
                return `data:image/png;base64,${data.artifacts[0].base64}`;
            } else {
                throw new Error("No image data received from Stability AI API");
            }
        } else if (config.imageApiType === 'replicate') {
            // Replicate API implementation would go here
            throw new Error("Replicate API integration not implemented yet");
        }
    } catch (error) {
        console.error("Error generating image:", error);
        throw new Error("Failed to generate image from AI API.");
    }

    return '';
}

// Image description function
export async function describeImageForColoring(
    image: { b64: string, mimeType: string },
    config: ApiConfig
): Promise<string> {
    const prompt = `You are an expert at analyzing images to create prompts for generative AI. Look at the attached image and describe it in a simple, clear, and concise way. This description will be used to generate a children's coloring book page for a 7-9 year old.

    Focus on these key elements:
    1.  **Main Subject:** What is the central character or object? Describe it simply (e.g., "a happy cartoon cat," "a simple rocket ship").
    2.  **Action/Pose:** What is the subject doing? (e.g., "playing with a ball of yarn," "flying through the stars").
    3.  **Key Surroundings:** Mention 1-2 important background elements (e.g., "with a big smiling sun in the corner," "surrounded by simple planet shapes").

    Keep the description short and direct. Do not describe colors, textures, or complex details. The goal is a prompt for a very simple, thick-lined coloring page.`;

    try {
        if (config.textApiType === 'claude') {
            const anthropic = new Anthropic({
                apiKey: config.textApiKey,
                dangerouslyAllowBrowser: true
            });

            const response = await anthropic.messages.create({
                model: 'claude-3-sonnet-20240229',
                max_tokens: 500,
                messages: [
                    {
                        role: 'user',
                        content: [
                            {
                                type: 'text',
                                text: prompt
                            },
                            {
                                type: 'image',
                                source: {
                                    type: 'base64',
                                    media_type: image.mimeType,
                                    data: image.b64
                                }
                            }
                        ]
                    }
                ]
            });

            return response.content[0].type === 'text' ? response.content[0].text.trim() : '';
        } else if (config.textApiType === 'openai') {
            const response = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.textApiKey}`
                },
                body: JSON.stringify({
                    model: 'gpt-4-vision-preview',
                    messages: [
                        {
                            role: 'user',
                            content: [
                                {
                                    type: 'text',
                                    text: prompt
                                },
                                {
                                    type: 'image_url',
                                    image_url: {
                                        url: `data:${image.mimeType};base64,${image.b64}`
                                    }
                                }
                            ]
                        }
                    ],
                    max_tokens: 500
                })
            });

            if (!response.ok) {
                throw new Error(`OpenAI Vision API error: ${response.statusText}`);
            }

            const data: OpenAIResponse = await response.json();
            return data.choices[0]?.message?.content?.trim() || '';
        }
    } catch (error) {
        console.error("Error describing image:", error);
        throw new Error("Failed to describe image using AI API.");
    }

    return '';
}