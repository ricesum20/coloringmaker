import Anthropic from '@anthropic-ai/sdk';

if (!process.env.CLAUDE_API_KEY) {
    throw new Error("CLAUDE_API_KEY environment variable not set");
}

const anthropic = new Anthropic({
    apiKey: process.env.CLAUDE_API_KEY,
    dangerouslyAllowBrowser: true
});

export async function generateDescription(theme: string): Promise<string> {
    const prompt = `'${theme}'라는 주제에 대해 7~9세 아이들이 이해하기 쉽게 간단한 설명체 (~는 ~입니다)로 300자 내외의 설명글을 한국어로 작성해줘. 대화체는 사용하지 마.`;

    try {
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
    } catch (error) {
        console.error("Error generating description:", error);
        throw new Error("Failed to generate description from Claude API.");
    }
}

export async function generateColoringImage(
    theme: string,
    description: string,
    userRequest?: string
): Promise<string> {
    // Claude API는 직접 이미지 생성을 지원하지 않으므로
    // 이미지 생성을 위한 상세한 프롬프트를 생성합니다
    const imagePrompt = `Create a simple black and white coloring book page for a young child (around 7 years old).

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
- **The image must NOT contain any text, letters, words, or numbers.** This is the most important rule. The image must be purely visual.

Please provide a detailed description of what this coloring page should look like, focusing on the layout, main elements, and how they should be arranged on the page.`;

    try {
        const response = await anthropic.messages.create({
            model: 'claude-3-sonnet-20240229',
            max_tokens: 1000,
            messages: [
                {
                    role: 'user',
                    content: imagePrompt
                }
            ]
        });

        const imageDescription = response.content[0].type === 'text' ? response.content[0].text : '';

        // 실제 이미지 생성을 위해서는 별도의 이미지 생성 API가 필요합니다
        // 여기서는 플레이스홀더 이미지를 반환합니다
        // 실제 구현에서는 DALL-E, Midjourney, Stable Diffusion 등의 API를 사용해야 합니다
        throw new Error("이미지 생성 기능은 별도의 이미지 생성 AI 서비스가 필요합니다. Claude API는 텍스트 생성만 지원합니다.");

    } catch (error) {
        console.error("Error generating image prompt:", error);
        throw new Error("Failed to generate image prompt from Claude API.");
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
    } catch (error) {
        console.error("Error describing image:", error);
        throw new Error("Failed to describe image using Claude API.");
    }
}