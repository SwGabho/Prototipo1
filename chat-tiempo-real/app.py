from flask import Flask, render_template, request, jsonify
from flask_socketio import SocketIO, emit, join_room, leave_room
from datetime import datetime
import sqlite3
import os

app = Flask(__name__)
app.config["SECRET_KEY"] = "123456"
socketio = SocketIO(app, cors_allowed_origins="*")

# Configuración de base de datos
DB_NAME = "chat.db"

def init_db():
    """Inicializa la base de datos"""
    conn = sqlite3.connect(DB_NAME)
    cursor = conn.cursor()
    
    # Tabla de salas
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS salas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT UNIQUE NOT NULL,
            fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    
    # Tabla de mensajes
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS mensajes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sala_id INTEGER NOT NULL,
            usuario TEXT NOT NULL,
            mensaje TEXT NOT NULL,
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (sala_id) REFERENCES salas(id)
        )
    """)
    
    # Crear sala general por defecto
    cursor.execute("INSERT OR IGNORE INTO salas (nombre) VALUES (?)", ("General",))
    
    conn.commit()
    conn.close()

def get_db_connection():
    """Obtiene conexión a la base de datos"""
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/salas", methods=["GET"])
def obtener_salas():
    """Obtiene lista de todas las salas"""
    conn = get_db_connection()
    salas = conn.execute("SELECT * FROM salas ORDER BY nombre").fetchall()
    conn.close()
    
    return jsonify([dict(sala) for sala in salas])

@app.route("/api/salas", methods=["POST"])
def crear_sala():
    """Crea una nueva sala"""
    data = request.get_json()
    nombre_sala = data.get("nombre", "").strip()
    
    if not nombre_sala:
        return jsonify({"error": "El nombre de la sala es requerido"}), 400
    
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("INSERT INTO salas (nombre) VALUES (?)", (nombre_sala,))
        conn.commit()
        sala_id = cursor.lastrowid
        conn.close()
        return jsonify({"id": sala_id, "nombre": nombre_sala}), 201
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({"error": "La sala ya existe"}), 400

@app.route("/api/mensajes/<int:sala_id>", methods=["GET"])
def obtener_mensajes(sala_id):
    """Obtiene historial de mensajes de una sala"""
    conn = get_db_connection()
    mensajes = conn.execute(
        "SELECT * FROM mensajes WHERE sala_id = ? ORDER BY timestamp ASC",
        (sala_id,)
    ).fetchall()
    conn.close()
    
    return jsonify([dict(msg) for msg in mensajes])

@socketio.on("join")
def on_join(data):
    """Usuario se une a una sala"""
    username = data["username"]
    room = data["room"]
    join_room(room)
    
@socketio.on("leave")
def on_leave(data):
    """Usuario abandona una sala"""
    username = data["username"]
    room = data["room"]
    leave_room(room)

@socketio.on("send_message")
def handle_message(data):
    """Recibe y distribuye mensajes en una sala"""
    room = data["room"]
    username = data["username"]
    message = data["message"]
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    
    # Guardar mensaje en base de datos
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO mensajes (sala_id, usuario, mensaje, timestamp) VALUES (?, ?, ?, ?)",
        (room, username, message, timestamp)
    )
    conn.commit()
    mensaje_id = cursor.lastrowid
    conn.close()
    
    # Emitir mensaje a todos en la sala
    emit("receive_message", {
        "id": mensaje_id,
        "username": username,
        "message": message,
        "timestamp": timestamp
    }, room=room)

if __name__ == "__main__":
    init_db()
    socketio.run(app, debug=True, host="0.0.0.0", port=5000)
