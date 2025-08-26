// background.js
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // Escuta apenas pela ação de criar a nota/atividade
    if (request.action === "createPipedriveActivity") {

        // ⚠️ CERTIFIQUE-SE DE QUE ESTA É A URL CORRETA DO SEU PROJETO VERCEL
        // Note que agora apontamos para um arquivo chamado 'sync.js' que criaremos a seguir.
        const VERCEL_API_URL = "https://pipedrive-proxy-api.vercel.app/api/sync";

        fetch(VERCEL_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(request.payload) 
        })
        .then(response => {
            // Se a resposta não for JSON, o erro será pego pelo .catch()
            if (!response.ok) {
                // Lança um erro para ser pego pelo .catch()
                throw new Error(`O servidor respondeu com status: ${response.status}`);
            }
            return response.json();
        })
        .then(data => {
            // Envia a resposta de sucesso de volta para o plugin
            sendResponse(data); 
        })
        .catch(error => {
            // Se houver qualquer erro (conexão, parsing de JSON, etc.), envia uma mensagem clara
            sendResponse({ success: false, error: `Erro de conexão: ${error.message}` });
        });

        // Informa ao Chrome que a resposta será assíncrona
        return true;
    }
});