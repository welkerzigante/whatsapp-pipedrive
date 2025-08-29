// --- Seletores do WhatsApp ---
const WHATSAPP_CONTACT_NAME_SELECTOR = '#main header span._ao3e'; 
const WHATSAPP_MESSAGE_SELECTOR = 'div.message-in, div.message-out';
const WHATSAPP_MESSAGE_TEXT_SELECTOR = '.copyable-text span.selectable-text';

// --- Funções de UI ---

function initializeUI() {
    console.log("Pipedrive Sync: Inicializando UI...");

    const fab = document.createElement('button');
    fab.id = 'pipedrive-fab';
    fab.classList.add('hidden');
    fab.innerHTML = `P <div id="fab-status-dot"></div>`;
    document.body.appendChild(fab);
    fab.addEventListener('click', togglePanelVisibility);

    const panel = document.createElement('div');
    panel.id = 'pipedrive-panel';
    panel.classList.add('hidden');
    panel.innerHTML = `
        <div id="pipedrive-panel-header"><h3>Sincronizar com Pipedrive</h3><button id="pipedrive-panel-close">&times;</button></div>
        <div id="pipedrive-contact-info">Monitorando: <span id="contact-name-display"></span></div>
        <div id="linked-id-info" class="hidden"></div>
        <div id="pipedrive-panel-content">
            <div class="input-group"><input type="number" id="pipedrive-deal-id" placeholder="ID do Deal"><button id="pipedrive-save-id">Salvar ID</button></div>
            <button id="pipedrive-sync-button">Salvar Conversa no Deal</button>
            
            <hr class="separator">
            
            <textarea id="pipedrive-custom-note" placeholder="Digite uma anotação rápida aqui..."></textarea>
            <button id="pipedrive-send-note-button">Salvar Anotação no Deal</button>

            <div id="pipedrive-status"></div>
        </div>
        <div id="last-sync-info" class="hidden"></div>
    `;
    document.body.appendChild(panel);

    document.getElementById('pipedrive-panel-close').addEventListener('click', () => togglePanelVisibility(false));
    document.getElementById('pipedrive-sync-button').addEventListener('click', processAndSendData);
    document.getElementById('pipedrive-save-id').addEventListener('click', saveDealIdForContact);
    document.getElementById('pipedrive-send-note-button').addEventListener('click', sendCustomNote); 

}

function manageUIState() {
    if (!chrome.runtime?.id) return;
    try {
        const contactNameEl = document.querySelector(WHATSAPP_CONTACT_NAME_SELECTOR);
        const fab = document.getElementById('pipedrive-fab');
        const panel = document.getElementById('pipedrive-panel');

        if (contactNameEl && fab) {
            fab.classList.remove('hidden');
            checkConversationStatus();
        } else if (fab && panel) {
            fab.classList.add('hidden');
            panel.classList.add('hidden');
        }
    } catch(e) { /* Ignora erros durante o recarregamento */ }
}

function togglePanelVisibility(show) {
    if (!chrome.runtime?.id) return;
    const panel = document.getElementById('pipedrive-panel');
    if (!panel) return;
    const shouldShow = typeof show === 'boolean' ? show : panel.classList.contains('hidden');
    
    if (shouldShow) {
        updatePanelInfo(); 
        panel.classList.remove('hidden');
    } else {
        panel.classList.add('hidden');
    }
}

async function updatePanelInfo() {
    if (!chrome.runtime?.id) return;
    try {
        const elements = {
            contactNameDisplay: document.getElementById('contact-name-display'),
            linkedIdInfo: document.getElementById('linked-id-info'),
            dealIdInput: document.getElementById('pipedrive-deal-id'),
            lastSyncInfo: document.getElementById('last-sync-info'),
            contactNameEl: document.querySelector(WHATSAPP_CONTACT_NAME_SELECTOR)
        };

        for (const key in elements) {
            if (!elements[key]) {
                console.error(`Pipedrive Sync: Elemento da UI não encontrado: ${key}. O painel não pode ser atualizado.`);
                return;
            }
        }

        const contactName = elements.contactNameEl.textContent;
        elements.contactNameDisplay.textContent = contactName;
        
        // Usamos a mesma chave segura para buscar a informação
        const storageKey = 'dealId_' + contactName;
        const storedData = await chrome.storage.sync.get([storageKey, 'syncStatus']);
        const dealId = storedData[storageKey];
        const syncStatus = storedData.syncStatus?.[contactName];

        if (dealId) {
            elements.dealIdInput.value = dealId;
            elements.linkedIdInfo.textContent = `Esta conversa será enviada para o Deal ID: ${dealId}`;
            elements.linkedIdInfo.classList.remove('hidden');
        } else {
            elements.dealIdInput.value = '';
            elements.linkedIdInfo.classList.add('hidden');
        }

        if (syncStatus?.lastSyncTimestamp) {
            const syncDate = new Date(syncStatus.lastSyncTimestamp);
            const formattedDate = syncDate.toLocaleString('pt-BR', {
                day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
            });
            elements.lastSyncInfo.textContent = `Última sincronização: ${formattedDate}`;
            elements.lastSyncInfo.classList.remove('hidden');
        } else {
            elements.lastSyncInfo.classList.add('hidden');
        }

    } catch (e) {
        if (!e.message.includes('Extension context invalidated')) {
            console.error("Pipedrive Sync Error in updatePanelInfo:", e);
        }
    }
}

async function checkConversationStatus() {
    if (!chrome.runtime?.id) return;
    try {
        const contactName = document.querySelector(WHATSAPP_CONTACT_NAME_SELECTOR)?.textContent;
        if (!contactName) return;
        const { syncStatus } = await chrome.storage.sync.get('syncStatus');
        const conversationData = syncStatus ? syncStatus[contactName] : null;
        const statusDot = document.getElementById('fab-status-dot');
        if (!statusDot) return;
        statusDot.className = ''; 
        if (!conversationData) {
            statusDot.classList.add('status-red');
        } else {
            const lastMessageIdentifier = getLastMessageIdentifier();
            if (lastMessageIdentifier && conversationData.lastMessageIdentifier !== lastMessageIdentifier) {
                statusDot.classList.add('status-yellow');
            } else {
                statusDot.classList.add('status-green');
            }
        }
    } catch (e) {
        if (!e.message.includes('Extension context invalidated')) {
            console.error("Pipedrive Sync Error in checkConversationStatus:", e);
        }
    }
}

function getLastMessageIdentifier() {
    const messages = document.querySelectorAll(WHATSAPP_MESSAGE_SELECTOR);
    if (messages.length === 0) return null;
    const lastMsg = messages[messages.length - 1];
    const textEl = lastMsg.querySelector(WHATSAPP_MESSAGE_TEXT_SELECTOR);
    const metaEl = lastMsg.querySelector('[data-pre-plain-text]');
    if (textEl && metaEl) {
        return metaEl.getAttribute('data-pre-plain-text') + textEl.textContent;
    }
    return null;
}

function processAndSendData() {
    if (!chrome.runtime?.id) return;
    const dealId = document.getElementById('pipedrive-deal-id').value;
    if (!dealId) { setStatusMessage('Erro: Vincule um ID para enviar.', '#dc3545'); return; }
    setStatusMessage('Copiando mensagens...', '#333');
    const contactName = document.querySelector(WHATSAPP_CONTACT_NAME_SELECTOR)?.textContent || 'Contato';
    const messages = Array.from(document.querySelectorAll(WHATSAPP_MESSAGE_SELECTOR));
    if (messages.length === 0) { setStatusMessage('Nenhuma mensagem encontrada na tela.', '#dc3545'); return; }
    let noteContent = `### Conversa WhatsApp com ${contactName}\n\n*Capturado em: ${new Date().toLocaleString('pt-BR')}*\n\n---\n\n`;
    messages.forEach(msg => {
        const textEl = msg.querySelector(WHATSAPP_MESSAGE_TEXT_SELECTOR);
        const metaEl = msg.querySelector('[data-pre-plain-text]');
        if (textEl && metaEl) {
            const text = textEl.textContent;
            const fullMeta = metaEl.getAttribute('data-pre-plain-text');
            const metaMatch = fullMeta.match(/\[(.*?)\]\s(.*?):/);
            if (metaMatch) {
                const time = metaMatch[1].split(',')[0];
                const sender = msg.classList.contains('message-out') ? "Você" : contactName;
                noteContent += `> [${time}] **${sender}**: ${text}\n\n`;
            }
        }
    });
    setStatusMessage('Enviando para o Pipedrive...', '#333');
    chrome.runtime.sendMessage({ action: "createPipedriveActivity", payload: { dealId, note: noteContent }}, async (response) => {
        try {
            if (!response || chrome.runtime.lastError) { throw new Error(chrome.runtime.lastError?.message || 'Resposta inválida do background script.'); }
            if (response.success) {
                setStatusMessage(`Sucesso! Anotação ${response.activityId} criada.`, '#008000', 5000);
                const lastMessageIdentifier = getLastMessageIdentifier();
                if (contactName && lastMessageIdentifier) {
                    const { syncStatus = {} } = await chrome.storage.sync.get('syncStatus');
                    syncStatus[contactName] = { 
                        lastMessageIdentifier: lastMessageIdentifier,
                        lastSyncTimestamp: new Date().toISOString()
                    };
                    await chrome.storage.sync.set({ syncStatus });
                    await checkConversationStatus();
                }
                setTimeout(() => togglePanelVisibility(false), 1000);
            } else {
                setStatusMessage(`Erro: ${response.error}`, '#dc3545', 5000);
            }
        } catch (e) {
            if (!e.message.includes('Extension context invalidated')) {
                console.error("Pipedrive Sync Error in sendMessage callback:", e);
                setStatusMessage(`Erro: ${e.message}`, '#dc3545', 5000);
            }
        }
    });
}

function sendCustomNote() {
    if (!chrome.runtime?.id) return;

    const dealId = document.getElementById('pipedrive-deal-id').value;
    const customNoteText = document.getElementById('pipedrive-custom-note').value;

    if (!dealId) {
        setStatusMessage('Erro: Vincule um ID de Deal primeiro.', '#dc3545');
        return;
    }
    if (!customNoteText.trim()) {
        setStatusMessage('Erro: O campo de anotação está vazio.', '#dc3545');
        return;
    }

    const contactName = document.querySelector(WHATSAPP_CONTACT_NAME_SELECTOR)?.textContent || 'Contato';
    const noteContent = `### Anotação Rápida sobre ${contactName}\n\n*Registrado em: ${new Date().toLocaleString('pt-BR')}*\n\n---\n\n${customNoteText}`;

    setStatusMessage('Enviando anotação para o Pipedrive...', '#333');
    
    // A ação é a mesma, pois o background script já sabe como lidar com isso
    chrome.runtime.sendMessage({ action: "createPipedriveActivity", payload: { dealId, note: noteContent }}, (response) => {
        try {
            if (!response || chrome.runtime.lastError) { throw new Error(chrome.runtime.lastError?.message || 'Resposta inválida do background script.'); }

            if (response.success) {
                setStatusMessage(`Sucesso! Anotação ${response.activityId} criada.`, '#008000', 5000);
                document.getElementById('pipedrive-custom-note').value = ''; // Limpa o campo após o sucesso
                setTimeout(() => togglePanelVisibility(false), 1000);
            } else {
                setStatusMessage(`Erro: ${response.error}`, '#dc3545', 5000);
            }
        } catch (e) {
            if (!e.message.includes('Extension context invalidated')) {
                console.error("Pipedrive Sync Error in sendCustomNote callback:", e);
                setStatusMessage(`Erro: ${e.message}`, '#dc3545', 5000);
            }
        }
    });
}

async function saveDealIdForContact() {
    if (!chrome.runtime?.id) return;
    try {
        const contactName = document.querySelector(WHATSAPP_CONTACT_NAME_SELECTOR)?.textContent;
        const dealId = document.getElementById('pipedrive-deal-id').value;
        if (contactName && dealId) {
            // Criamos uma chave segura para evitar o erro de limite de tamanho
            const storageKey = 'dealId_' + contactName;
            await chrome.storage.sync.set({ [storageKey]: dealId });

            setStatusMessage('ID salvo para este contato!', '#008000');
            updatePanelInfo();
        } else {
            setStatusMessage('Insira um ID para salvar.', '#dc3545');
        }
    } catch (e) {
        if (!e.message.includes('Extension context invalidated')) {
            console.error("Pipedrive Sync Error in saveDealIdForContact:", e);
        }
    }
}

function setStatusMessage(message, color = '#333', duration = 3000) {
    if (!chrome.runtime?.id) return;
    const statusEl = document.getElementById('pipedrive-status');
    if(statusEl) {
        statusEl.textContent = message;
        statusEl.style.color = color;
        if (duration > 0) {
            setTimeout(() => {
                if (statusEl.textContent === message) statusEl.textContent = '';
            }, duration);
        }
    }
}

function main() {
    if (document.getElementById('pipedrive-fab')) {
        return;
    }
    initializeUI();
    setInterval(manageUIState, 2000);
}

if (chrome.runtime?.id) {
    main();
} else {
    console.log("Pipedrive Sync: Contexto da extensão invalidado. O script não será executado.");
}