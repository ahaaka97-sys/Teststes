import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { generateInitialAdventure, generateNextTurnStream } from './services/geminiService';
import type { Message, CharacterStats, GameState, AIConfig, InventoryItem as InventoryItemType, ActiveEffect, CharacterCondition } from './types';

// --- Helper Components & Icons ---

const UserIcon: React.FC = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-orange-300" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" />
    </svg>
);

const ModelIcon: React.FC = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15.5 8.5L12 12l-3.5-3.5" /><path d="M12 19c-5 0-9-3-9-6 0-1.7.9-3.2 2.3-4.2" /><path d="M12 5c5 0 9 3 9 6 0 1.7-.9 3.2-2.3 4.2" /><path d="M20 13.8c.6-.6.9-1.3.9-2.3A6.98 6.98 0 0012 5c-1.8 0-3.4.7-4.6 1.8" /><path d="M4.1 11.5c-.4.5-.6 1.1-.6 1.9 0 3.3 4 6 9 6 1.8 0 3.4-.7 4.6-1.8" />
    </svg>
);

const StatBar: React.FC<{ label: string; value: number; maxValue: number; icon: React.ReactNode; isBuffed?: boolean; color: string }> = ({ label, value, maxValue, icon, isBuffed = false, color }) => {
    const percentage = Math.max(0, Math.min(100, (value / maxValue) * 100));
    return (
        <div className={`mb-3 p-2 rounded-md bg-slate-900/50 border border-slate-700 transition-all duration-300 ${isBuffed ? 'stat-buffed' : ''}`}>
            <div className="flex justify-between items-center mb-1 text-slate-300">
                <div className="flex items-center gap-2">
                    {icon}
                    <span className="font-bold">{label}</span>
                </div>
                <span>{value} / {maxValue}</span>
            </div>
            <div className="w-full bg-slate-700 rounded-full h-2.5">
                <div className={color} style={{ width: `${percentage}%`, height: '100%', borderRadius: 'inherit', transition: 'width 0.5s ease-in-out' }}></div>
            </div>
        </div>
    );
};

const InventoryItemComponent: React.FC<{ item: InventoryItemType; onAction: (itemName: string, action: 'use' | 'gift' | 'sell') => void }> = ({ item, onAction }) => {
    const [actionsVisible, setActionsVisible] = useState(false);
    const [detailsVisible, setDetailsVisible] = useState(false);
    const itemRef = useRef<HTMLDivElement>(null);

    const handleActionClick = (action: 'use' | 'gift' | 'sell') => {
        onAction(item.name, action);
        setActionsVisible(false);
    };

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (itemRef.current && !itemRef.current.contains(event.target as Node)) {
                setActionsVisible(false);
                setDetailsVisible(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div ref={itemRef} className="relative">
            <button
                onClick={() => setActionsVisible(!actionsVisible)}
                className="w-full text-left p-2 bg-slate-800/60 hover:bg-slate-700/80 rounded-md border border-slate-600/50 transition-colors duration-200"
            >
                {item.name} {item.quantity > 1 && `(x${item.quantity})`}
            </button>
            {actionsVisible && (
                <div className="absolute z-10 -top-1 left-full ml-2 w-28 bg-slate-900 border border-slate-600 rounded-md shadow-lg flex flex-col p-1">
                    <button onClick={() => handleActionClick('use')} className="text-left px-3 py-1 hover:bg-slate-700 rounded">Use</button>
                    <button onClick={() => handleActionClick('gift')} className="text-left px-3 py-1 hover:bg-slate-700 rounded">Gift</button>
                    <button onClick={() => handleActionClick('sell')} className="text-left px-3 py-1 hover:bg-slate-700 rounded">Sell</button>
                    <button onClick={() => setDetailsVisible(!detailsVisible)} className="text-left px-3 py-1 hover:bg-slate-700 rounded">Details</button>
                </div>
            )}
            {detailsVisible && (
                 <div className="absolute z-20 top-0 left-full ml-2 p-3 w-64 bg-slate-950 border border-yellow-500/50 rounded-lg shadow-xl">
                    <p className="font-bold text-yellow-400">{item.name}</p>
                    <p className="text-sm text-slate-300 italic mt-1">{item.description}</p>
                </div>
            )}
        </div>
    );
};

// --- Main App ---

const App: React.FC = () => {
    const [gameState, setGameState] = useState<GameState>('setup');
    const [history, setHistory] = useState<Message[]>([]);
    const [currentInput, setCurrentInput] = useState('');
    const [streamingResponse, setStreamingResponse] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [stats, setStats] = useState<CharacterStats | null>(null);
    const [maxHealth, setMaxHealth] = useState(100);
    const [inventory, setInventory] = useState<InventoryItemType[]>([]);
    const [aiConfig, setAiConfig] = useState<AIConfig>({ temperature: 0.75 });
    const [gameOverReason, setGameOverReason] = useState("");

    const chatEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [history, streamingResponse]);
    
    // --- Game Logic Callbacks ---

    const startGame = useCallback(async (genre: string, setting: string) => {
        setIsLoading(true);
        setHistory([]);
        setInventory([]);
        try {
            const { stats: initialStats, initialStory } = await generateInitialAdventure(genre, setting);
            setStats(initialStats);
            setMaxHealth(initialStats.health);
            setHistory([{ role: 'model', text: initialStory }]);
            setGameState('playing');
        } catch (error) {
            console.error("Failed to start game:", error);
            setGameState('error');
        } finally {
            setIsLoading(false);
        }
    }, []);

    const parseAndProcessCommands = useCallback((responseText: string): string => {
        let processedText = responseText;
        const commandRegex = /\[(STAT_UPDATE|INVENTORY_ADD|INVENTORY_REMOVE|EFFECT_ADD|GAME_OVER):\s*([^\]]+)\]/g;
        
        const commands = [...responseText.matchAll(commandRegex)];
        if (commands.length === 0) return responseText;

        processedText = responseText.replace(commandRegex, "").trim();

        setStats(prevStats => {
            if (!prevStats) return null;
            let newStats = { ...prevStats };
            let newInventory = [...inventory];
            let gameOver = false;
            let reason = "";
            
            for (const match of commands) {
                const command = match[1];
                const value = match[2].trim();

                if (command === 'STAT_UPDATE') {
                    const updates = Object.fromEntries(
                        value.split(',').map(part => {
                            const [key, val] = part.split('=').map(s => s.trim());
                            return [key, parseInt(val, 10)];
                        })
                    );
                    newStats = {
                        ...newStats,
                        health: Math.max(0, Math.min(maxHealth, (newStats.health || 0) + (updates.health || 0))),
                        strength: Math.max(0, Math.min(30, (newStats.strength || 0) + (updates.strength || 0))),
                        dexterity: Math.max(0, Math.min(30, (newStats.dexterity || 0) + (updates.dexterity || 0))),
                    };
                } else if (command === 'INVENTORY_ADD') {
                    try {
                        const item = JSON.parse(value) as InventoryItemType;
                        const existingItemIndex = newInventory.findIndex(i => i.name === item.name);
                        if (existingItemIndex !== -1) {
                            newInventory[existingItemIndex].quantity += item.quantity;
                        } else {
                            newInventory.push(item);
                        }
                    } catch (e) { console.error("Failed to parse INVENTORY_ADD JSON:", value, e); }
                } else if (command === 'INVENTORY_REMOVE') {
                     const existingItemIndex = newInventory.findIndex(i => i.name === value);
                     if (existingItemIndex !== -1) {
                         newInventory[existingItemIndex].quantity -= 1;
                         if (newInventory[existingItemIndex].quantity <= 0) {
                             newInventory.splice(existingItemIndex, 1);
                         }
                     }
                } else if (command === 'EFFECT_ADD') {
                    try {
                        const effect = JSON.parse(value) as ActiveEffect;
                        newStats.activeEffects = [...newStats.activeEffects, effect];
                    } catch (e) { console.error("Failed to parse EFFECT_ADD JSON:", value, e); }
                } else if (command === 'GAME_OVER') {
                    gameOver = true;
                    reason = value;
                }
            }
            
            setInventory(newInventory);
            if (gameOver) {
                setGameOverReason(reason);
                setGameState('gameover');
            } else if (newStats.health <= 0) {
                setGameOverReason("Your wounds overwhelm you, and your adventure comes to a sudden, tragic end.");
                setGameState('gameover');
            }
            return newStats;
        });

        return processedText;
    }, [inventory, maxHealth]);

    const handleSubmit = useCallback(async (prompt: string) => {
        if (!prompt.trim() || isLoading || !stats) return;

        const newHistory: Message[] = [...history, { role: 'user', text: prompt }];
        setHistory(newHistory);
        setCurrentInput('');
        setIsLoading(true);
        setStreamingResponse('');

        let updatedStats = { ...stats };
        updatedStats.activeEffects = updatedStats.activeEffects
            .map(effect => ({ ...effect, turnsRemaining: effect.turnsRemaining - 1 }))
            .filter(effect => effect.turnsRemaining > 0);

        setStats(updatedStats);
        
        const characterCondition = getCharacterCondition(updatedStats, maxHealth);

        try {
            const stream = generateNextTurnStream(newHistory, updatedStats, inventory, characterCondition, aiConfig);
            let fullResponse = '';
            for await (const chunk of stream) {
                fullResponse += chunk;
                setStreamingResponse(fullResponse);
            }
            const processedText = parseAndProcessCommands(fullResponse);
            setHistory(prev => [...prev, { role: 'model', text: processedText }]);
        } catch (error) {
            console.error("Error during streaming:", error);
            setHistory(prev => [...prev, { role: 'model', text: "Sorry, a darkness has fallen over Aerthos and I cannot respond. Please try again." }]);
        } finally {
            setIsLoading(false);
            setStreamingResponse('');
        }
    }, [isLoading, stats, history, inventory, aiConfig, maxHealth, parseAndProcessCommands]);
    
    const handleItemAction = (itemName: string, action: 'use' | 'gift' | 'sell') => {
        const command = `[ACTION: ${action.toUpperCase()}] ${itemName}`;
        const displayMessage = `You attempt to ${action} the ${itemName}.`;

        setHistory(prev => [...prev, { role: 'user', text: displayMessage }]);
        // This bypasses the normal submit to send a hidden command
        handleSubmit(command); 
    };
    
    // --- UI Rendering ---

    const characterCondition = useMemo(() => getCharacterCondition(stats, maxHealth), [stats, maxHealth]);
    const isLowHealth = stats ? (stats.health / maxHealth) <= 0.3 : false;

    return (
        <div className={`relative min-h-screen w-full transition-all duration-500`}>
            {isLowHealth && <div className="absolute inset-0 z-50 low-health-vignette"></div>}

            <main className="flex h-screen p-4 gap-4">
                {gameState === 'setup' && <GameSetup onStart={startGame} isLoading={isLoading} />}
                {gameState === 'error' && <ErrorState />}
                {gameState === 'gameover' && <GameOver reason={gameOverReason} onRestart={() => setGameState('setup')} />}
                
                {(gameState === 'playing') && stats && (
                    <>
                        <CharacterSheet stats={stats} maxHealth={maxHealth} inventory={inventory} onAction={handleItemAction} aiConfig={aiConfig} onAiConfigChange={setAiConfig} />
                        <ChatInterface history={history} streamingResponse={streamingResponse} currentInput={currentInput} onInputChange={setCurrentInput} onSubmit={handleSubmit} isLoading={isLoading} />
                    </>
                )}
            </main>
        </div>
    );
};


const GameSetup: React.FC<{ onStart: (genre: string, setting: string) => void; isLoading: boolean }> = ({ onStart, isLoading }) => {
    const [genre, setGenre] = useState('Dark Fantasy');
    const [setting, setSetting] = useState('a forgotten, rain-slicked crypt');

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onStart(genre, setting);
    };

    return (
        <div className="w-full h-full flex flex-col items-center justify-center text-center p-4">
            <div className="max-w-2xl w-full bg-slate-800/50 p-8 rounded-xl border border-slate-700 shadow-2xl">
                <h1 className="text-6xl font-serif text-orange-400 mb-2">Chronicles of Aerthos</h1>
                <p className="text-slate-400 mb-8">Describe your adventure to begin.</p>
                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label htmlFor="genre" className="block text-lg text-left text-slate-300 mb-2 font-serif">Genre</label>
                        <input id="genre" value={genre} onChange={e => setGenre(e.target.value)} className="w-full p-3 bg-slate-900/80 border border-slate-600 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 transition"/>
                    </div>
                    <div>
                        <label htmlFor="setting" className="block text-lg text-left text-slate-300 mb-2 font-serif">Setting</label>
                        <input id="setting" value={setting} onChange={e => setSetting(e.target.value)} className="w-full p-3 bg-slate-900/80 border border-slate-600 rounded-md focus:outline-none focus:ring-2 focus:ring-orange-500 transition"/>
                    </div>
                    <button type="submit" disabled={isLoading} className="w-full py-3 px-6 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-md text-lg transition-all duration-300 disabled:bg-slate-600 disabled:cursor-not-allowed">
                        {isLoading ? 'Conjuring World...' : 'Begin Adventure'}
                    </button>
                </form>
            </div>
        </div>
    );
};

const GameOver: React.FC<{ reason: string; onRestart: () => void }> = ({ reason, onRestart }) => (
    <div className="w-full h-full flex items-center justify-center bg-black/70">
        <div className="text-center p-10 bg-slate-900 border-2 border-red-800 rounded-lg shadow-2xl max-w-xl">
            <h2 className="text-7xl font-serif text-red-500 mb-4">You Have Died</h2>
            <p className="text-slate-300 mb-8 text-lg italic">"{reason}"</p>
            <button onClick={onRestart} className="py-2 px-8 bg-slate-700 hover:bg-slate-600 text-white font-bold rounded-md text-lg transition-colors">
                New Adventure
            </button>
        </div>
    </div>
);

const ErrorState: React.FC = () => (
    <div className="w-full h-full flex items-center justify-center text-center p-4">
        <div className="max-w-lg">
            <h2 className="text-4xl font-serif text-red-500 mb-4">An Unforeseen Calamity</h2>
            <p className="text-slate-400">The world of Aerthos has become unstable. The ancient magicks that power this simulation have failed. Please refresh the page to try again.</p>
        </div>
    </div>
);

const CharacterSheet: React.FC<{
    stats: CharacterStats;
    maxHealth: number;
    inventory: InventoryItemType[];
    onAction: (itemName: string, action: 'use' | 'gift' | 'sell') => void;
    aiConfig: AIConfig;
    onAiConfigChange: (config: AIConfig) => void;
}> = ({ stats, maxHealth, inventory, onAction, aiConfig, onAiConfigChange }) => {
    const getStatBuff = (statName: 'health' | 'strength' | 'dexterity') => stats.activeEffects.find(e => e.stat === statName);
    
    return (
        <aside className="w-96 flex-shrink-0 bg-slate-800/50 rounded-lg border border-slate-700 p-4 flex flex-col">
            <h2 className="text-3xl font-serif text-center mb-4 text-orange-400 border-b-2 border-slate-600 pb-2">Character Sheet</h2>
            <div className="text-center mb-4">
                <p className="text-xl font-bold text-slate-200">{stats.characterClass}</p>
            </div>
            
            <StatBar label="Health" value={stats.health} maxValue={maxHealth} isBuffed={!!getStatBuff('health')} color="bg-red-600" icon={<svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clipRule="evenodd" /></svg>} />
            <StatBar label="Strength" value={stats.strength} maxValue={30} isBuffed={!!getStatBuff('strength')} color="bg-orange-500" icon={<svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-orange-300" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.5 16a3.5 3.5 0 11-7 0 3.5 3.5 0 017 0zm9-11a3.5 3.5 0 11-7 0 3.5 3.5 0 017 0zM5 4a1 1 0 00-1 1v1.586l-2.707 2.707a1 1 0 000 1.414L4 13.414V15a1 1 0 001 1h1.586l2.707 2.707a1 1 0 001.414 0L13.414 16H15a1 1 0 001-1v-1.586l2.707-2.707a1 1 0 000-1.414L16 6.586V5a1 1 0 00-1-1h-1.586l-2.707-2.707a1 1 0 00-1.414 0L6.586 4H5z" clipRule="evenodd" /></svg>} />
            <StatBar label="Dexterity" value={stats.dexterity} maxValue={30} isBuffed={!!getStatBuff('dexterity')} color="bg-sky-500" icon={<svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-sky-300" viewBox="0 0 20 20" fill="currentColor"><path d="M10 2a6 6 0 00-6 6v3.586l-1.707 1.707A1 1 0 003 15v1a1 1 0 001 1h12a1 1 0 001-1v-1a1 1 0 00-.293-.707L16 11.586V8a6 6 0 00-6-6zM8 2.05A8.002 8.002 0 0118 8v3.586a1 1 0 00.293.707l.004.004 1.414 1.414a1 1 0 01.293.707V16a3 3 0 01-3 3H3a3 3 0 01-3-3v-1.464a1 1 0 01.293-.707l1.414-1.414.004-.004A1 1 0 002 11.586V8a8.002 8.002 0 016-5.95z"/></svg>} />

            <div className="my-2 border-t-2 border-slate-600"></div>

            {stats.activeEffects.length > 0 && (
                <>
                    <h3 className="text-xl font-serif mb-2 text-yellow-400">Active Effects</h3>
                    <div className="space-y-1 text-sm mb-2">
                        {stats.activeEffects.map(effect => (
                            <div key={effect.name} className="bg-slate-900/50 p-2 rounded-md text-slate-300">
                                <span className="font-bold">{effect.name}:</span> +{effect.modifier} {effect.stat} ({effect.turnsRemaining} turns left)
                            </div>
                        ))}
                    </div>
                    <div className="my-2 border-t-2 border-slate-600"></div>
                </>
            )}

            <h3 className="text-xl font-serif mb-2 text-yellow-400">Inventory</h3>
            <div className="space-y-2 flex-grow overflow-y-auto pr-2">
                {inventory.length > 0 ? inventory.map(item => <InventoryItemComponent key={item.name} item={item} onAction={onAction} />) : <p className="text-slate-500 italic">Your pockets are empty.</p>}
            </div>

            <div className="my-2 border-t-2 border-slate-600"></div>

             <div>
                <h3 className="text-xl font-serif mb-2 text-yellow-400">AI Controls</h3>
                <label htmlFor="temperature" className="block text-sm text-slate-400 mb-1">Creativity (Temperature)</label>
                <input id="temperature" type="range" min="0" max="1" step="0.05" value={aiConfig.temperature} onChange={(e) => onAiConfigChange({ ...aiConfig, temperature: parseFloat(e.target.value) })}
                    className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer" />
                 <div className="flex justify-between text-xs text-slate-500">
                    <span>Focused</span>
                    <span>Creative</span>
                </div>
            </div>
        </aside>
    );
};

const ChatInterface: React.FC<{
    history: Message[];
    streamingResponse: string;
    currentInput: string;
    onInputChange: (value: string) => void;
    onSubmit: (prompt: string) => void;
    isLoading: boolean;
}> = ({ history, streamingResponse, currentInput, onInputChange, onSubmit, isLoading }) => {
    const chatEndRef = useRef<HTMLDivElement>(null);
     useEffect(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [history, streamingResponse]);
    
    return (
        <div className="flex-grow flex flex-col bg-slate-800/50 rounded-lg border border-slate-700 overflow-hidden">
            <div className="flex-grow p-6 overflow-y-auto space-y-6">
                {history.map((msg, idx) => (
                    <ChatMessageComponent key={idx} message={msg} />
                ))}
                {streamingResponse && <ChatMessageComponent message={{ role: 'model', text: streamingResponse }} isStreaming />}
                 <div ref={chatEndRef} />
            </div>
            <div className="p-4 border-t border-slate-700">
                <form onSubmit={e => { e.preventDefault(); onSubmit(currentInput); }} className="relative">
                    <input
                        type="text"
                        value={isLoading ? "AI is thinking..." : currentInput}
                        onChange={e => onInputChange(e.target.value)}
                        disabled={isLoading}
                        placeholder="What do you do next?"
                        className="w-full p-4 pr-16 bg-slate-900/80 border border-slate-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 transition text-white"
                    />
                    <button type="submit" disabled={isLoading} className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-md bg-orange-600 hover:bg-orange-700 disabled:bg-slate-600 transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 10l7-7m0 0l7 7m-7-7v18" /></svg>
                    </button>
                </form>
            </div>
        </div>
    );
};

const ChatMessageComponent: React.FC<{ message: Message; isStreaming?: boolean }> = React.memo(({ message, isStreaming = false }) => {
    const isUser = message.role === 'user';
    return (
        <div className={`flex items-start gap-4 ${isUser ? 'justify-end' : 'justify-start'}`}>
            <div className={`flex items-start gap-4 ${isUser ? 'flex-row-reverse' : ''} max-w-3xl w-full`}>
                <div className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center ${isUser ? 'bg-orange-900/50' : 'bg-amber-900/50'}`}>
                    {isUser ? <UserIcon /> : <ModelIcon />}
                </div>
                <div className={`px-5 py-3 rounded-lg prose prose-invert prose-p:text-slate-200 prose-p:leading-relaxed ${isUser ? 'bg-orange-950/60' : 'bg-slate-700/50'} font-serif text-lg`}>
                   {message.text.split('\n').map((line, i) => <p key={i} className="mb-2 last:mb-0">{line}</p>)}
                   {isStreaming && <span className="inline-block w-2 h-5 bg-orange-400 animate-pulse ml-1"></span>}
                </div>
            </div>
        </div>
    );
});

// --- Utility Functions ---
const getCharacterCondition = (stats: CharacterStats | null, maxHealth: number): CharacterCondition => {
    if (!stats) return 'Healthy';
    const healthPercentage = stats.health / maxHealth;
    if (healthPercentage > 0.7) return 'Healthy';
    if (healthPercentage > 0.3) return 'Bloodied';
    return 'Wounded';
};


export default App;
