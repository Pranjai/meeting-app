import express from 'express';
import cors from 'cors';
import { createServer } from 'http';
import { Server } from 'socket.io';
import pool from './db.ts';

const PORT = process.env.PORT || 8080
const HOST = '0.0.0.0';

const app = express();
const httpServer = createServer(app);

const io = new Server(httpServer, {
    cors: {
        origin: `http://localhost:3000`,
        methods: ["GET", "POST"],
        credentials: true,
    }
})
app.use(express.json());
app.use(cors({
    origin: `http://localhost:3000`,
    credentials: true,
}));

console.log(pool.eventNames());

interface User {
    id: string,
    sockedId: string,
    name: string,
}

interface Room {
    id: string,
    users: Map<string, User>,
    createdAt: Date,
}

class RoomManager {
    private rooms = new Map<string, Room>();

    createRoom(roomId: string): Room {
        const room: Room = {
            id: roomId,
            users: new Map(),
            createdAt: new Date(),
        }
        this.rooms.set(roomId, room);
        return room;
    }

    getRoom(roomId: string): Room {
        return this.rooms.get(roomId) || this.createRoom(roomId);
    }

    addUserToRoom(roomId: string, user: User): void {
        const room = this.getRoom(roomId);
        room.users.set(user.sockedId, user);
    }

    getUsersInRoom(roomId: string): User[] {
        const room = this.getRoom(roomId);
        return Array.from(room.users.values());
    }

    removeUserFromRoom(roomId: string, userId: string): void {
        const room = this.rooms.get(roomId);
        if(room) {
            room.users.delete(userId);
        }
    }
}

const roomManager = new RoomManager();

io.on('connection', (socket) => {
    socket.on('join-room', (data: {roomId: string, userName: string}) => {
        console.log(`Connected to ${socket.id}`);
        const { roomId, userName } = data;
        socket.data.roomId = roomId;

        const user: User = {
            id: socket.id,
            sockedId: socket.id,
            name: userName,
        }

        socket.join(roomId)
        roomManager.addUserToRoom(roomId, user);

        const usersInRoom = roomManager.getUsersInRoom(roomId);
        socket.emit('existing-users', usersInRoom.filter(user => user.id !== socket.id));
        socket.to(roomId).emit('user-joined', user);
    });

    socket.on('offer', (data: {
        offer: RTCSessionDescriptionInit,
        receiverId: string,
        roomId: string,
    }) => {
        socket.to(data.receiverId).emit('offer', {
            offer: data.offer,
            senderId: socket.id,
            roomId: data.roomId,
        })
    })

    socket.on('answer', (data: {
        answer: RTCSessionDescriptionInit,
        senderId: string,
        roomId: string,
    }) => {
        console.log("Sending answer to ")
        socket.to(data.senderId).emit('answer', {
            answer: data.answer,
            answererId: socket.id,
            roomId: data.roomId,
        });
    })

    socket.on('ice-candidate', (data: {
        candidate: RTCIceCandidate,
        receiverId: string,
        roomId: string,
    }) => {
        socket.to(data.receiverId).emit('ice-candidate', {
            candidate: data.candidate,
            senderId: socket.id,
            roomId: data.roomId,
        });
    })

    socket.on('leave-room', (data: { roomId: string }) => {
        console.log("Leaving");
        roomManager.removeUserFromRoom(data.roomId, socket.id);
        socket.leave(data.roomId);
        socket.to(data.roomId).emit('user-left', socket.id);
    })

    socket.on('disconnect', () => {
        console.log("Disconnected");
        roomManager.removeUserFromRoom(socket.data.roomId, socket.id);
        socket.to(socket.data.roomId).emit('user-left', socket.id);
        socket._cleanup();
    })
})

let rooms: string[] = [];

app.post("/create-meeting", () => {
    const meetingId = Math.random().toString(36).substring(2, 11);
    rooms.push(meetingId);
    console.log(rooms);
})

httpServer.listen(PORT, HOST, (): void => {
    console.log(`Server is running on port: ${PORT}`);
})
