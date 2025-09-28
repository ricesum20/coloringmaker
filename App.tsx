import React, { useState, useCallback, ChangeEvent, useEffect } from 'react';
import { generateDescription, generateColoringImage, describeImageForColoring } from './services/aiService';
import { AppStep, Worksheet, ApiConfig } from './types';
import { LoadingSpinner, DownloadIcon, RegenerateIcon, CheckIcon, CreateIcon, PlusIcon, UploadIcon, TrashIcon } from './components/Icons';

// Type assertion for jsPDF and html2canvas from window object
declare const jspdf: any;
declare const html2canvas: any;

type RegenerationMode = 'text' | 'upload';
interface ReferenceImage {
    b64: string;
    mimeType: string;
    name: string;
}

const App: React.FC = () => {
    const [step, setStep] = useState<AppStep>(AppStep.API_CONFIGURATION);
    const [apiConfig, setApiConfig] = useState<ApiConfig>(() => {
        // Load from localStorage if available
        const saved = localStorage.getItem('coloringmaker-api-config');
        if (saved) {
            try {
                return JSON.parse(saved);
            } catch (e) {
                console.error('Failed to parse saved API config');
            }
        }
        return {
            textApiType: 'claude',
            textApiKey: '',
            imageApiType: 'openai',
            imageApiKey: ''
        };
    });

    // State for the current worksheet being created
    const [rawThemeInput, setRawThemeInput] = useState<string>('');
    const [themeQueue, setThemeQueue] = useState<string[]>([]);
    const [currentThemeIndex, setCurrentThemeIndex] = useState<number>(0);
    const [theme, setTheme] = useState<string>('');
    const [description, setDescription] = useState<string>('');
    const [imageUrl, setImageUrl] = useState<string>('');
    const [regenerationPrompt, setRegenerationPrompt] = useState<string>('');
    const [regenerationMode, setRegenerationMode] = useState<RegenerationMode>('text');
    const [referenceImage, setReferenceImage] = useState<ReferenceImage | null>(null);

    // List of generated worksheets
    const [worksheets, setWorksheets] = useState<Worksheet[]>([]);
    const [selectedWorksheetId, setSelectedWorksheetId] = useState<string | null>(null);

    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isDescribing, setIsDescribing] = useState<boolean>(false);
    const [isDownloading, setIsDownloading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);

    // Global layout settings (used as defaults for new worksheets)
    const [titleSize, setTitleSize] = useState<number>(50);
    const [descriptionSize, setDescriptionSize] = useState<number>(14);
    const [imageHeight, setImageHeight] = useState<number>(50);

    // Effect to select the first worksheet when entering preview mode
    useEffect(() => {
        if (step === AppStep.WORKSHEET_PREVIEW && worksheets.length > 0 && !selectedWorksheetId) {
            setSelectedWorksheetId(worksheets[0].id);
        }
    }, [step, worksheets, selectedWorksheetId]);

    // Save API config to localStorage whenever it changes
    useEffect(() => {
        localStorage.setItem('coloringmaker-api-config', JSON.stringify(apiConfig));
    }, [apiConfig]);

    // Skip API configuration if keys are already saved
    useEffect(() => {
        if (step === AppStep.API_CONFIGURATION && apiConfig.textApiKey && apiConfig.imageApiKey) {
            setStep(AppStep.THEME_INPUT);
        }
    }, [step, apiConfig]);


    const processTheme = useCallback(async (index: number, themes: string[]) => {
        if (index >= themes.length) {
            setStep(AppStep.WORKSHEET_PREVIEW); // All done
            return;
        }

        const currentTheme = themes[index]?.trim();
        if (!currentTheme) {
            // Skip empty lines and process next
            processTheme(index + 1, themes);
            return;
        }

        setCurrentThemeIndex(index);
        setTheme(currentTheme);
        setIsLoading(true);
        setError(null);
        setStep(AppStep.DESCRIPTION_EDIT); // Visually indicate loading for description
        
        try {
            const generatedDesc = await generateDescription(currentTheme, apiConfig);
            setDescription(generatedDesc);
        } catch (e) {
            setError(`'${currentTheme}' 주제의 설명 생성에 실패했습니다. 다시 시도해주세요.`);
            console.error(e);
            setStep(AppStep.THEME_INPUT); // Reset to start on failure
        } finally {
            setIsLoading(false);
        }
    }, []);

    const handleStartBatchGeneration = () => {
        if (!rawThemeInput.trim()) {
            setError('주제를 입력해주세요.');
            return;
        }
        const themes = rawThemeInput.split('\n').filter(t => t.trim() !== '');
        if (themes.length === 0) {
            setError('유효한 주제를 입력해주세요.');
            return;
        }
        setThemeQueue(themes);
        processTheme(0, themes);
    };

    const handleImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            const dataUrl = e.target?.result as string;
            const mimeType = dataUrl.substring(dataUrl.indexOf(':') + 1, dataUrl.indexOf(';'));
            const b64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
            setReferenceImage({ b64, mimeType, name: file.name });
        };
        reader.readAsDataURL(file);
    };

    const handleGenerateImage = async () => {
        let finalPrompt = '';

        setIsLoading(true);
        setError(null);
        setStep(AppStep.IMAGE_GENERATION);

        try {
            if (regenerationMode === 'upload' && referenceImage) {
                setIsDescribing(true);
                const imageDescription = await describeImageForColoring(referenceImage, apiConfig);
                finalPrompt = imageDescription;
                setIsDescribing(false);
            } else {
                finalPrompt = regenerationPrompt;
            }

            const generatedImageUrl = await generateColoringImage(theme, description, apiConfig, finalPrompt);
            setImageUrl(generatedImageUrl);

            // Clear prompts after use
            setRegenerationPrompt('');
            setReferenceImage(null);
            
            setStep(AppStep.IMAGE_READY);
        } catch (e) {
            setError('이미지 생성에 실패했습니다. 다시 시도해주세요.');
            console.error(e);
            setStep(AppStep.DESCRIPTION_EDIT);
        } finally {
            setIsLoading(false);
            setIsDescribing(false);
        }
    };
    
    const handleConfirmAndProceed = () => {
        const newWorksheet: Worksheet = {
            id: Date.now().toString(),
            theme,
            description,
            imageUrl,
            titleSize,
            descriptionSize,
            imageHeight,
        };
        const updatedWorksheets = [...worksheets, newWorksheet];
        setWorksheets(updatedWorksheets);

        const nextIndex = currentThemeIndex + 1;
        if (nextIndex < themeQueue.length) {
            processTheme(nextIndex, themeQueue);
        } else {
            // This was the last theme, go to preview
            setRawThemeInput('');
            setTheme('');
            setDescription('');
            setImageUrl('');
            setThemeQueue([]);
            setCurrentThemeIndex(0);
            setSelectedWorksheetId(newWorksheet.id); // Select the last created worksheet
            setStep(AppStep.WORKSHEET_PREVIEW);
        }
    };

    const handleStartNewWorksheet = () => {
        setTheme('');
        setDescription('');
        setImageUrl('');
        setSelectedWorksheetId(null);
        setStep(AppStep.THEME_INPUT);
    };

    const handleLayoutChange = (id: string, property: 'imageHeight' | 'titleSize' | 'descriptionSize', value: number) => {
        setWorksheets(prev => 
            prev.map(ws => 
                ws.id === id ? { ...ws, [property]: value } : ws
            )
        );
    };

    const handleDownloadPdf = useCallback(async () => {
        if (worksheets.length === 0) {
            setError("다운로드할 활동지가 없습니다.");
            return;
        }

        setIsDownloading(true);
        setError(null);

        const { jsPDF } = jspdf;
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = pdf.internal.pageSize.getHeight();

        try {
            const worksheetElements = document.querySelectorAll('.worksheet-preview-instance');

            for (let i = 0; i < worksheetElements.length; i++) {
                const element = worksheetElements[i] as HTMLElement;

                if (i > 0) {
                    pdf.addPage();
                }
                const canvas = await html2canvas(element, { scale: 3, useCORS: true });
                const imgData = canvas.toDataURL('image/png');
                const canvasHeight = canvas.height;
                const canvasWidth = canvas.width;
                const ratio = canvasHeight / canvasWidth;
                const imgHeight = pdfWidth * ratio;
                let height = imgHeight > pdfHeight ? pdfHeight : imgHeight;
                pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, height);
            }
            
            pdf.save(`컬러링_학습지_모음.pdf`);

        } catch (e) {
            setError("PDF 생성에 실패했습니다. 다시 시도해주세요.");
            console.error(e);
        } finally {
            setIsDownloading(false);
        }

    }, [worksheets]);
    
    const selectedWorksheet = worksheets.find(ws => ws.id === selectedWorksheetId);

    const renderStep = () => {
        const totalThemes = themeQueue.length;
        const currentThemeNum = currentThemeIndex + 1;
        const progressIndicator = totalThemes > 1 ? `(${currentThemeNum}/${totalThemes})` : '';

        switch (step) {
            case AppStep.API_CONFIGURATION:
                return (
                    <div className="w-full max-w-2xl">
                        <h2 className="text-xl sm:text-2xl font-bold text-center mb-4 text-gray-700">API 설정</h2>
                        <p className="text-center text-gray-500 mb-6 text-sm sm:text-base">텍스트 생성과 이미지 생성을 위한 API를 설정해주세요.</p>

                        <div className="bg-white p-4 sm:p-6 rounded-lg shadow-lg space-y-6">
                            {/* Text API Configuration */}
                            <div>
                                <h3 className="text-lg font-semibold mb-3 text-gray-800">텍스트 생성 API</h3>
                                <div className="space-y-3">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">API 선택</label>
                                        <select
                                            value={apiConfig.textApiType}
                                            onChange={(e) => setApiConfig(prev => ({...prev, textApiType: e.target.value as 'claude' | 'openai'}))}
                                            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        >
                                            <option value="claude">Claude (Anthropic)</option>
                                            <option value="openai">GPT (OpenAI)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">API 키</label>
                                        <input
                                            type="password"
                                            value={apiConfig.textApiKey}
                                            onChange={(e) => setApiConfig(prev => ({...prev, textApiKey: e.target.value}))}
                                            placeholder={apiConfig.textApiType === 'claude' ? 'Claude API 키 입력' : 'OpenAI API 키 입력'}
                                            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Image API Configuration */}
                            <div>
                                <h3 className="text-lg font-semibold mb-3 text-gray-800">이미지 생성 API</h3>
                                <div className="space-y-3">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">API 선택</label>
                                        <select
                                            value={apiConfig.imageApiType}
                                            onChange={(e) => setApiConfig(prev => ({...prev, imageApiType: e.target.value as 'openai' | 'stability' | 'replicate'}))}
                                            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        >
                                            <option value="openai">DALL-E (OpenAI)</option>
                                            <option value="stability">Stable Diffusion (Stability AI)</option>
                                            <option value="replicate">Replicate (개발 예정)</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-2">API 키</label>
                                        <input
                                            type="password"
                                            value={apiConfig.imageApiKey}
                                            onChange={(e) => setApiConfig(prev => ({...prev, imageApiKey: e.target.value}))}
                                            placeholder={
                                                apiConfig.imageApiType === 'openai' ? 'OpenAI API 키 입력' :
                                                apiConfig.imageApiType === 'stability' ? 'Stability AI API 키 입력' :
                                                'Replicate API 키 입력'
                                            }
                                            className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="bg-blue-50 p-4 rounded-lg">
                                <p className="text-sm text-blue-800">
                                    <strong>안내:</strong> API 키는 브라우저에만 저장되며 서버로 전송되지 않습니다.
                                    각 API 제공업체에서 발급받은 키를 입력해주세요.
                                </p>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3">
                                <button
                                    onClick={() => {
                                        setApiConfig({
                                            textApiType: 'claude',
                                            textApiKey: '',
                                            imageApiType: 'openai',
                                            imageApiKey: ''
                                        });
                                    }}
                                    className="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition text-sm"
                                >
                                    설정 초기화
                                </button>
                                <button
                                    onClick={() => setStep(AppStep.THEME_INPUT)}
                                    disabled={!apiConfig.textApiKey || !apiConfig.imageApiKey}
                                    className="flex-1 px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition"
                                >
                                    설정 완료 및 시작하기
                                </button>
                            </div>
                        </div>
                    </div>
                );
            case AppStep.THEME_INPUT:
                return (
                    <div className="w-full max-w-lg px-4">
                        <div className="flex flex-col sm:flex-row items-center justify-between mb-4">
                            <h2 className="text-xl sm:text-2xl font-bold text-gray-700">1. 주제 입력</h2>
                            <button
                                onClick={() => setStep(AppStep.API_CONFIGURATION)}
                                className="mt-2 sm:mt-0 px-3 py-1 text-sm bg-gray-200 text-gray-600 rounded-lg hover:bg-gray-300 transition"
                            >
                                API 설정 변경
                            </button>
                        </div>
                        <p className="text-center text-gray-500 mb-6 text-sm sm:text-base">학습지 주제를 한 줄에 하나씩 입력해주세요.</p>
                        <div className="flex flex-col gap-4">
                            <textarea
                                value={rawThemeInput}
                                onChange={(e) => setRawThemeInput(e.target.value)}
                                placeholder="예: 우주 탐험&#10;귀여운 동물들&#10;바닷속 친구들"
                                rows={4}
                                className="w-full p-3 border border-gray-300 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                            />
                            <button onClick={handleStartBatchGeneration} disabled={isLoading} className="w-full px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition flex items-center justify-center">
                                {isLoading ? <LoadingSpinner /> : '생성 시작'}
                            </button>
                        </div>
                    </div>
                );
            case AppStep.DESCRIPTION_EDIT:
            case AppStep.IMAGE_GENERATION:
            case AppStep.IMAGE_READY:
                return (
                    <div className="w-full max-w-4xl space-y-8">
                        <div>
                            <h2 className="text-2xl font-bold text-center mb-4 text-gray-700">2. 대본 확인 및 이미지 생성 {progressIndicator}</h2>
                            <p className="text-center text-gray-500 mb-6">
                                <strong>주제: {theme}</strong><br/>
                                생성된 대본을 확인하고 필요하다면 수정한 뒤, 컬러링 이미지를 생성하세요.
                            </p>
                        </div>
                        <div className="p-6 bg-white rounded-lg shadow-lg">
                            <label className="block text-lg font-semibold text-gray-800 mb-2">설명 대본</label>
                            {isLoading && step === AppStep.DESCRIPTION_EDIT ? (
                                <div className="w-full h-[120px] bg-gray-100 rounded-lg flex items-center justify-center">
                                    <LoadingSpinner />
                                    <p className="ml-4 text-gray-600">대본을 생성하고 있습니다...</p>
                                </div>
                            ) : (
                                <textarea
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    rows={5}
                                    className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 transition"
                                />
                            )}
                            <div className="flex justify-end mt-4">
                                {step === AppStep.DESCRIPTION_EDIT && !isLoading && (
                                    <button onClick={() => handleGenerateImage()} disabled={isLoading} className="px-6 py-3 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 disabled:bg-gray-400 transition flex items-center gap-2">
                                        <CheckIcon /> 확인 및 이미지 생성
                                    </button>
                                )}
                            </div>
                        </div>

                        {step === AppStep.IMAGE_GENERATION && (
                             <div className="flex flex-col items-center justify-center p-8 bg-white rounded-lg shadow-lg h-96">
                                <LoadingSpinner size="h-12 w-12" />
                                <p className="mt-4 text-lg text-gray-600 font-semibold animate-pulse">
                                    {isDescribing ? '참고 이미지를 분석하고 있어요...' : '컬러링 도안을 만들고 있어요...'}
                                </p>
                            </div>
                        )}
                        
                        {step === AppStep.IMAGE_READY && imageUrl && (
                            <div className="p-6 bg-white rounded-lg shadow-lg">
                                 <h3 className="text-lg font-semibold text-gray-800 mb-4">생성된 컬러링 도안</h3>
                                <div className="border-4 border-dashed border-gray-200 rounded-lg p-4 flex justify-center bg-gray-50">
                                     <img src={imageUrl} alt="Generated coloring page" className="max-w-full max-h-[400px] object-contain rounded-md" />
                                </div>
                                
                                <div className="mt-4">
                                    <h4 className="text-md font-semibold text-gray-700 mb-2">이미지 재생성</h4>
                                    <div className="flex border border-gray-300 rounded-lg overflow-hidden">
                                        <button onClick={() => setRegenerationMode('text')} className={`flex-1 p-2 text-sm font-medium ${regenerationMode === 'text' ? 'bg-blue-500 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}>텍스트로 요청</button>
                                        <button onClick={() => setRegenerationMode('upload')} className={`flex-1 p-2 text-sm font-medium ${regenerationMode === 'upload' ? 'bg-blue-500 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}>이미지 참고</button>
                                    </div>
                                    <div className="mt-2 p-4 border border-gray-300 border-t-0 rounded-b-lg">
                                        {regenerationMode === 'text' ? (
                                             <input
                                                type="text"
                                                value={regenerationPrompt}
                                                onChange={(e) => setRegenerationPrompt(e.target.value)}
                                                placeholder="예: 로봇을 더 크게 그려줘"
                                                className="w-full p-2 border border-gray-300 rounded-lg shadow-sm focus:ring-1 focus:ring-blue-500"
                                                onKeyDown={(e) => e.key === 'Enter' && handleGenerateImage()}
                                            />
                                        ) : (
                                            <div>
                                                {!referenceImage ? (
                                                <label className="w-full flex flex-col items-center px-4 py-6 bg-white text-blue-500 rounded-lg shadow-sm tracking-wide border border-blue-500 cursor-pointer hover:bg-blue-500 hover:text-white">
                                                    <UploadIcon/>
                                                    <span className="mt-2 text-base leading-normal">참고할 이미지 선택</span>
                                                    <input type='file' className="hidden" accept="image/*" onChange={handleImageUpload} />
                                                </label>
                                                ) : (
                                                    <div className="flex items-center justify-between p-2 bg-gray-100 rounded-lg">
                                                        <span className="text-sm text-gray-700 truncate">{referenceImage.name}</span>
                                                        <button onClick={() => setReferenceImage(null)} className="p-1 text-red-500 hover:bg-red-100 rounded-full">
                                                            <TrashIcon/>
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="flex justify-end gap-4 mt-6">
                                    <button onClick={() => handleGenerateImage()} disabled={isLoading} className="px-6 py-3 bg-yellow-500 text-white font-semibold rounded-lg shadow-md hover:bg-yellow-600 disabled:bg-gray-400 transition flex items-center gap-2">
                                        <RegenerateIcon /> 이미지 재생성
                                    </button>
                                     <button onClick={handleConfirmAndProceed} className="px-6 py-3 bg-purple-600 text-white font-semibold rounded-lg shadow-md hover:bg-purple-700 transition flex items-center gap-2">
                                        <CreateIcon /> 
                                        {currentThemeIndex < themeQueue.length - 1 ? '다음 주제로 진행' : '완료 및 미리보기'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                );
            case AppStep.WORKSHEET_PREVIEW:
                 return (
                    <div className="w-full max-w-7xl mx-auto flex flex-col lg:flex-row gap-4 lg:gap-8 px-2 sm:px-4">
                        <div className="flex-1 bg-gray-200 p-2 sm:p-4 rounded-lg">
                             <h2 className="text-lg sm:text-xl lg:text-2xl font-bold text-center mb-4 text-gray-700">3. 활동지 미리보기 및 조정</h2>
                            <p className="text-center text-gray-500 mb-4 sm:mb-6 text-sm sm:text-base">활동지를 클릭하여 선택한 뒤, 개별 레이아웃을 조정하고 다운로드하세요.</p>
                            <div className="h-[50vh] sm:h-[60vh] lg:h-[70vh] overflow-y-auto flex flex-wrap justify-center gap-2 sm:gap-4 p-2 sm:p-4 bg-gray-800/10 rounded-md">
                                {worksheets.map(ws => (
                                    <div
                                        key={ws.id}
                                        className={`worksheet-preview-instance w-[210mm] h-[297mm] bg-white shadow-lg p-8 flex flex-col origin-top cursor-pointer border-4 transition-all ${selectedWorksheetId === ws.id ? 'border-blue-500' : 'border-transparent'}`}
                                        style={{transform: 'scale(0.2) scale(0.25)', transformOrigin: 'top center'}}
                                        onClick={() => setSelectedWorksheetId(ws.id)}
                                    >
                                        <div className="flex-shrink-0" style={{ height: `${ws.imageHeight}%`}}>
                                            {ws.imageUrl && <img src={ws.imageUrl} alt={ws.theme} className="w-full h-full object-contain" />}
                                        </div>
                                        <div className="flex-shrink-0 flex flex-col items-center justify-center mt-4 px-4">
                                            <h1 className="text-gray-300" style={{ fontSize: `${ws.titleSize}pt`, fontWeight: 'bold', textAlign: 'center' }}>{ws.theme}</h1>
                                            <p className="mt-4 text-justify whitespace-pre-wrap" style={{ fontSize: `${ws.descriptionSize}pt` }}>{ws.description}</p>
                                        </div>
                                    </div>
                                ))}
                                {worksheets.length === 0 && <div className="text-center text-gray-500 self-center">생성된 활동지가 없습니다.</div>}
                            </div>
                        </div>

                        <div className="w-full lg:w-80 p-6 bg-white rounded-lg shadow-lg self-start mt-10">
                            <h3 className="text-xl font-bold mb-6 text-gray-800 border-b pb-2">레이아웃 조정</h3>
                            {selectedWorksheet ? (
                                <div className="space-y-6">
                                    <div>
                                        <label htmlFor="image-height" className="block text-sm font-medium text-gray-700">이미지 높이: {selectedWorksheet.imageHeight}%</label>
                                        <input id="image-height" type="range" min="30" max="70" value={selectedWorksheet.imageHeight} onChange={(e) => handleLayoutChange(selectedWorksheet.id, 'imageHeight', Number(e.target.value))} className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer" />
                                    </div>
                                    <div>
                                        <label htmlFor="title-size" className="block text-sm font-medium text-gray-700">주제 크기: {selectedWorksheet.titleSize}pt</label>
                                        <input id="title-size" type="range" min="20" max="80" value={selectedWorksheet.titleSize} onChange={(e) => handleLayoutChange(selectedWorksheet.id, 'titleSize', Number(e.target.value))} className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer" />
                                    </div>
                                    <div>
                                        <label htmlFor="desc-size" className="block text-sm font-medium text-gray-700">대본 크기: {selectedWorksheet.descriptionSize}pt</label>
                                        <input id="desc-size" type="range" min="8" max="24" value={selectedWorksheet.descriptionSize} onChange={(e) => handleLayoutChange(selectedWorksheet.id, 'descriptionSize', Number(e.target.value))} className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer" />
                                    </div>
                                </div>
                            ) : (
                                <p className="text-center text-gray-500">조정할 활동지를 선택하세요.</p>
                            )}
                             <div className="mt-8 pt-4 border-t">
                                <button onClick={handleStartNewWorksheet} className="w-full mb-4 px-6 py-3 bg-green-600 text-white font-semibold rounded-lg shadow-md hover:bg-green-700 transition flex items-center justify-center gap-2">
                                    <PlusIcon/> 새 활동지 추가하기
                                </button>
                                <button onClick={handleDownloadPdf} disabled={isDownloading || worksheets.length === 0} className="w-full px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 disabled:bg-gray-400 transition flex items-center justify-center gap-2">
                                    {isDownloading ? <LoadingSpinner /> : <DownloadIcon />}
                                    {isDownloading ? 'PDF 생성 중...' : '전체 다운로드 (PDF)'}
                                </button>
                            </div>
                        </div>
                    </div>
                );
        }
    };

    return (
        <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-start sm:justify-center p-2 sm:p-4 lg:p-8 font-sans">
            <div className="text-center mb-6 sm:mb-10 w-full">
                <h1 className="text-2xl sm:text-3xl lg:text-4xl xl:text-5xl font-extrabold text-gray-800 leading-tight">
                    주제 컬러링 & 설명<br className="sm:hidden"/> 학습지 생성기
                </h1>
                <p className="mt-2 sm:mt-3 text-sm sm:text-base lg:text-lg text-gray-600 max-w-2xl mx-auto px-4">
                    아이들의 상상력을 자극하는 맞춤형 학습지를 손쉽게 만들어보세요.
                </p>
            </div>
            <div className="w-full flex items-center justify-center">
                {error && (
                    <div
                        className="fixed top-2 sm:top-5 left-2 right-2 sm:left-auto sm:right-auto sm:max-w-md bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg shadow-md z-50 text-center cursor-pointer"
                        role="alert"
                        onClick={()=>setError(null)}
                    >
                        {error}
                    </div>
                )}
                {renderStep()}
            </div>
        </div>
    );
};

export default App;