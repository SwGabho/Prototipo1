// ===== Variables globales =====
let socket;
let currentUsername = '';
let currentRoom = null;
let currentRoomName = '';

// ===== Inicialización =====
document.addEventListener('DOMContentLoaded', function() {
    // Mostrar modal de nombre de usuario
    const usernameModal = new bootstrap.Modal(document.getElementById('usernameModal'));
    usernameModal.show();
    
    // Event listeners
    document.getElementById('btnSetUsername').addEventListener('click', setUsername);
    document.getElementById('usernameInput').addEventListener('keypress', function(e) {
        if (e.key === 'Enter') setUsername();
    });
    
    document.getElementById('btnCreateRoom').addEventListener('click', createRoom);
    document.getElementById('roomNameInput').addEventListener('keypress', function(e) {
        if (e.key === 'Enter') createRoom();
    });
    
    document.getElementById('messageForm').addEventListener('submit', sendMessage);
});

// ===== Funciones de autenticación =====
function setUsername() {
    const input = document.getElementById('usernameInput');
    const username = input.value.trim();
    
    if (username.length < 2) {
        input.classList.add('is-invalid');
        return;
    }
    
    input.classList.remove('is-invalid');
    currentUsername = username;
    
    // Actualizar UI
    document.getElementById('currentUsername').textContent = `Conectado como: ${currentUsername}`;
    
    // Cerrar modal
    const modal = bootstrap.Modal.getInstance(document.getElementById('usernameModal'));
    modal.hide();
    
    // Inicializar Socket.IO
    initializeSocket();
    
    // Cargar salas
    loadRooms();
}

// ===== Socket.IO =====
function initializeSocket() {
    socket = io();
    
    // Recibir mensajes
    socket.on('receive_message', function(data) {
        displayMessage(data);
    });
    
    socket.on('connect', function() {
        console.log('Conectado al servidor');
    });
    
    socket.on('disconnect', function() {
        console.log('Desconectado del servidor');
    });
}

// ===== Funciones de salas =====
async function loadRooms() {
    try {
        const response = await fetch('/api/salas');
        const rooms = await response.json();
        
        const roomsList = document.getElementById('roomsList');
        roomsList.innerHTML = '';
        
        rooms.forEach(room => {
            const roomElement = createRoomElement(room);
            roomsList.appendChild(roomElement);
        });
        
    } catch (error) {
        console.error('Error al cargar salas:', error);
    }
}

function createRoomElement(room) {
    const div = document.createElement('div');
    div.className = 'room-item';
    div.dataset.roomId = room.id;
    div.dataset.roomName = room.nombre;
    
    div.innerHTML = `
        <i class="fas fa-hashtag"></i>
        <span>${room.nombre}</span>
    `;
    
    div.addEventListener('click', () => joinRoom(room.id, room.nombre));
    
    return div;
}

async function createRoom() {
    const input = document.getElementById('roomNameInput');
    const roomName = input.value.trim();
    
    if (roomName.length < 2) {
        input.classList.add('is-invalid');
        return;
    }
    
    input.classList.remove('is-invalid');
    
    try {
        const response = await fetch('/api/salas', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ nombre: roomName })
        });
        
        if (response.ok) {
            const room = await response.json();
            
            // Cerrar modal
            const modal = bootstrap.Modal.getInstance(document.getElementById('createRoomModal'));
            modal.hide();
            
            // Limpiar input
            input.value = '';
            
            // Recargar lista de salas
            await loadRooms();
            
            // Unirse automáticamente a la nueva sala
            joinRoom(room.id, room.nombre);
            
        } else {
            const error = await response.json();
            alert(error.error || 'Error al crear la sala');
        }
        
    } catch (error) {
        console.error('Error al crear sala:', error);
        alert('Error al crear la sala');
    }
}

async function joinRoom(roomId, roomName) {
    // Si ya estamos en una sala, salir primero
    if (currentRoom !== null) {
        socket.emit('leave', {
            username: currentUsername,
            room: currentRoom
        });
    }
    
    // Actualizar sala actual
    currentRoom = roomId;
    currentRoomName = roomName;
    
    // Unirse a la nueva sala
    socket.emit('join', {
        username: currentUsername,
        room: roomId
    });
    
    // Actualizar UI
    document.getElementById('currentRoomName').textContent = roomName;
    
    // Actualizar estado activo en la lista
    document.querySelectorAll('.room-item').forEach(item => {
        item.classList.remove('active');
    });
    document.querySelector(`[data-room-id="${roomId}"]`).classList.add('active');
    
    // Habilitar input de mensajes
    document.getElementById('messageInput').disabled = false;
    document.getElementById('btnSend').disabled = false;
    document.getElementById('messageInput').focus();
    
    // Cargar historial de mensajes
    await loadMessages(roomId);
}

async function loadMessages(roomId) {
    try {
        const response = await fetch(`/api/mensajes/${roomId}`);
        const messages = await response.json();
        
        const container = document.getElementById('messagesContainer');
        container.innerHTML = '';
        
        if (messages.length === 0) {
            container.innerHTML = `
                <div class="welcome-message">
                    <i class="fas fa-comment-dots fa-3x mb-3"></i>
                    <h5>Sin mensajes aún</h5>
                    <p class="text-muted">Sé el primero en enviar un mensaje en esta sala</p>
                </div>
            `;
            return;
        }
        
        // Agrupar mensajes por fecha
        const messagesByDate = groupMessagesByDate(messages);
        
        // Renderizar mensajes
        for (const [date, msgs] of Object.entries(messagesByDate)) {
            // Agregar separador de fecha
            const dateDiv = document.createElement('div');
            dateDiv.className = 'message-date';
            dateDiv.innerHTML = `<span>${formatDate(date)}</span>`;
            container.appendChild(dateDiv);
            
            // Agregar mensajes
            msgs.forEach(msg => {
                displayMessage(msg, false);
            });
        }
        
        // Scroll al final
        scrollToBottom();
        
    } catch (error) {
        console.error('Error al cargar mensajes:', error);
    }
}

function groupMessagesByDate(messages) {
    const grouped = {};
    
    messages.forEach(msg => {
        const date = msg.timestamp.split(' ')[0];
        if (!grouped[date]) {
            grouped[date] = [];
        }
        grouped[date].push(msg);
    });
    
    return grouped;
}

// ===== Funciones de mensajes =====
function sendMessage(e) {
    e.preventDefault();
    
    const input = document.getElementById('messageInput');
    const message = input.value.trim();
    
    if (message === '' || currentRoom === null) return;
    
    // Emitir mensaje
    socket.emit('send_message', {
        room: currentRoom,
        username: currentUsername,
        message: message
    });
    
    // Limpiar input
    input.value = '';
    input.focus();
}

function displayMessage(data, scrollDown = true) {
    const container = document.getElementById('messagesContainer');
    
    // Remover mensaje de bienvenida si existe
    const welcomeMsg = container.querySelector('.welcome-message');
    if (welcomeMsg) {
        welcomeMsg.remove();
    }
    
    // Verificar si necesitamos agregar separador de fecha
    const messageDate = data.timestamp.split(' ')[0];
    const lastDateSeparator = container.querySelector('.message-date:last-of-type');
    
    if (!lastDateSeparator || lastDateSeparator.querySelector('span').dataset.date !== messageDate) {
        const dateDiv = document.createElement('div');
        dateDiv.className = 'message-date';
        dateDiv.innerHTML = `<span data-date="${messageDate}">${formatDate(messageDate)}</span>`;
        container.appendChild(dateDiv);
    }
    
    // Crear elemento de mensaje
    const messageDiv = document.createElement('div');
    const isSent = data.username === currentUsername;
    messageDiv.className = `message ${isSent ? 'sent' : 'received'}`;
    
    const time = data.timestamp.split(' ')[1].substring(0, 5);
    
    messageDiv.innerHTML = `
        <div class="message-content">
            ${!isSent ? `
                <div class="message-header">
                    <span class="message-username">${escapeHtml(data.username)}</span>
                    <span class="message-time">${time}</span>
                </div>
            ` : ''}
            <div class="message-text">${escapeHtml(data.message)}</div>
            ${isSent ? `<div class="text-end"><span class="message-time">${time}</span></div>` : ''}
        </div>
    `;
    
    container.appendChild(messageDiv);
    
    if (scrollDown) {
        scrollToBottom();
    }
}

// ===== Funciones auxiliares =====
function scrollToBottom() {
    const container = document.getElementById('messagesContainer');
    container.scrollTop = container.scrollHeight;
}

function formatDate(dateString) {
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    // Normalizar fechas (sin hora)
    const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const yesterdayOnly = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate());
    
    if (dateOnly.getTime() === todayOnly.getTime()) {
        return 'Hoy';
    } else if (dateOnly.getTime() === yesterdayOnly.getTime()) {
        return 'Ayer';
    } else {
        const options = { day: 'numeric', month: 'long', year: 'numeric' };
        return date.toLocaleDateString('es-ES', options);
    }
}

function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}

// ===== Auto-reconexión =====
window.addEventListener('online', function() {
    console.log('Conexión restaurada');
    if (socket && !socket.connected) {
        socket.connect();
    }
});

window.addEventListener('offline', function() {
    console.log('Conexión perdida');
});
