import { GoogleGenAI } from "@google/genai";

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export async function generateDescription(theme: string): Promise<string> {
    const prompt = `'{theme}'라는 주제에 대해 7~9세 아이들이 이해하기 쉽게 간단한 설명체 (~는 ~입니다)로 300자 내외의 설명글을 한국어로 작성해줘. 대화체는 사용하지 마.`;
    
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt.replace('{theme}', theme),
        });
        return response.text.trim();
    } catch (error) {
        console.error("Error generating description:", error);
        throw new Error("Failed to generate description from Gemini API.");
    }
}

export async function generateColoringImage(
    theme: string, 
    description: string,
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
        const response = await ai.models.generateImages({
            model: 'imagen-4.0-generate-001',
            prompt: prompt,
            config: {
                numberOfImages: 1,
                outputMimeType: 'image/png',
                aspectRatio: '1:1',
            },
        });

        if (response?.generatedImages?.length > 0) {
            const base64ImageBytes = response.generatedImages[0].image.imageBytes;
            return `data:image/png;base64,${base64ImageBytes}`;
        } else {
            console.error("API response did not contain images:", response);
            throw new Error("No image was generated.");
        }
    } catch (error) {
        console.error("Error generating image:", error);
        throw new Error("Failed to generate image from Gemini API.");
    }
}


export async function describeImageForColoring(image: { b64: string, mimeType: string }): Promise<string> {
    const prompt = `You are an expert at analyzing images to create prompts for generative AI. Look at the attached image and describe it in a simple, clear, and concise way. This description will be used to generate a children's coloring book page for a 7-9 year old.
    
    Focus on these key elements:
    1.  **Main Subject:** What is the central character or object? Describe it simply (e.g., "a happy cartoon cat," "a simple rocket ship").
    2.  **Action/Pose:** What is the subject doing? (e.g., "playing with a ball of yarn," "flying through the stars").
    3.  **Key Surroundings:** Mention 1-2 important background elements (e.g., "with a big smiling sun in the corner," "surrounded by simple planet shapes").
    
    Keep the description short and direct. Do not describe colors, textures, or complex details. The goal is a prompt for a very simple, thick-lined coloring page.`;

    try {
        const imagePart = {
            inlineData: {
                data: image.b64,
                mimeType: image.mimeType,
            },
        };
        const textPart = { text: prompt };

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: [textPart, imagePart] },
        });

        return response.text.trim();
    } catch (error) {
        console.error("Error describing image:", error);
        throw new Error("Failed to describe image using Gemini API.");
    }
}