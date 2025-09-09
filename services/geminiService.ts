import { GoogleGenAI, Type, Content } from "@google/genai";
import { INITIAL_SETUP_PROMPT, createSystemPrompt } from '../constants';
import type { CharacterStats, Message, AIConfig, InventoryItem, CharacterCondition } from '../types';

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
const model = "gemini-2.5-flash";

export async function generateInitialAdventure(genre: string, setting: string): Promise<{ stats: CharacterStats, initialStory: string }> {
    const response = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: INITIAL_SETUP_PROMPT(genre, setting) }] }],
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    characterClass: { type: Type.STRING },
                    health: { type: Type.INTEGER },
                    strength: { type: Type.INTEGER },
                    dexterity: { type: Type.INTEGER },
                    initialStoryText: { type: Type.STRING },
                },
                required: ["characterClass", "health", "strength", "dexterity", "initialStoryText"]
            },
        },
    });

    const data = JSON.parse(response.text);
    
    return {
        stats: {
            characterClass: data.characterClass,
            health: data.health,
            strength: data.strength,
            dexterity: data.dexterity,
            activeEffects: [],
        },
        initialStory: data.initialStoryText,
    };
}

function formatHistoryForAI(history: Message[]): Content[] {
    return history.map(msg => ({
        role: msg.role,
        parts: [{ text: msg.text }]
    }));
}

export async function* generateNextTurnStream(
    history: Message[],
    stats: CharacterStats,
    inventory: InventoryItem[],
    condition: CharacterCondition,
    aiConfig: AIConfig
): AsyncGenerator<string, void, unknown> {
    const systemInstruction = createSystemPrompt(stats, inventory, condition);
    const contents = formatHistoryForAI(history);

    const response = await ai.models.generateContentStream({
        model,
        contents,
        config: {
            systemInstruction: systemInstruction,
            ...aiConfig,
        }
    });

    for await (const chunk of response) {
        yield chunk.text;
    }
}