import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server as HttpServer } from 'http';
import { AuthService } from './authService';
import { RoomService } from './roomService';
import { MessageRepository } from '../repositories/messageRepository';
import { WhiteboardRepository } from '../repositories/whiteboardRepository';
import { VoteRepository } from '../repositories/voteRepository';
import { RoomMemberRepository } from '../repositories/roomMemberRepository';

let ioInstance: SocketIOServer | null = null;

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function initSocketIO(server: HttpServer): SocketIOServer {
  const io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    pingTimeout: 30000,
    pingInterval: 10000,
  });

  ioInstance = io;

  // Socket middleware for authentication (optional on connect, required for secure actions)
  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.replace('Bearer ', '');
    if (token) {
      const payload = AuthService.verifyAccessToken(token);
      if (payload) {
        (socket as any).user = payload;
      }
    }
    next();
  });

  io.on('connection', (socket: Socket) => {
    let currentRoomId: string | null = null;
    const user = (socket as any).user;

    // Join room
    socket.on('join-room', async (data: { roomId: string; displayName?: string; photoURL?: string }) => {
      const { roomId } = data;
      if (!roomId) return;

      if (currentRoomId) {
        socket.leave(currentRoomId);
      }

      currentRoomId = roomId;
      socket.join(roomId);

      const userId = user?.uid || socket.id;
      const displayName = user?.displayName || data.displayName || 'Guest';

      if (user?.uid) {
        await RoomMemberRepository.updatePresence(roomId, user.uid, 'online', 'online');
      }

      io.to(roomId).emit('member:joined', {
        userId,
        displayName,
        photoURL: data.photoURL || '',
        timestamp: new Date().toISOString(),
      });
    });

    // Leave room
    socket.on('leave-room', async (data: { roomId: string }) => {
      const { roomId } = data;
      if (!roomId) return;

      socket.leave(roomId);
      if (user?.uid) {
        await RoomMemberRepository.updatePresence(roomId, user.uid, 'offline', 'offline');
      }

      io.to(roomId).emit('member:left', {
        userId: user?.uid || socket.id,
        timestamp: new Date().toISOString(),
      });
      currentRoomId = null;
    });

    // Chat message
    socket.on('chat:message', async (data: { roomId: string; message: string; text?: string; isAI?: boolean }) => {
      const { roomId, message, text, isAI } = data;
      const content = message || text;
      if (!roomId || !content) return;

      const senderId = user?.uid || 'guest';
      const senderDisplayName = user?.displayName || 'Member';

      // Persist in MongoDB
      const savedMessage = await MessageRepository.create({
        roomId,
        senderId,
        senderDisplayName,
        message: content,
        text: content,
        isAI: !!isAI,
      });

      // Broadcast to room
      io.to(roomId).emit('chat:message', savedMessage.toJSON());
    });

    // Room reactions
    socket.on('reaction:send', (data: { roomId: string; emoji: string }) => {
      const { roomId, emoji } = data;
      if (!roomId || !emoji) return;

      io.to(roomId).emit('reaction:new', {
        id: Math.random().toString(36).substring(2, 9),
        roomId,
        userId: user?.uid || socket.id,
        displayName: user?.displayName || 'Member',
        emoji,
        timestamp: new Date().toISOString(),
      });
    });

    // Synchronized playback control
    socket.on('playback:update', async (data: {
      roomId: string;
      isPlaying: boolean;
      currentTime: number;
      revision: number;
    }) => {
      const { roomId, isPlaying, currentTime, revision } = data;
      if (!roomId) return;

      // Persist in MongoDB
      if (user?.uid) {
        await RoomService.updatePlayback(roomId, user.uid, isPlaying, currentTime, revision);
      }

      // Broadcast to all other peers in the room
      socket.to(roomId).emit('playback:update', {
        isPlaying,
        currentTime,
        playbackRevision: revision,
        playbackUpdatedAt: new Date().toISOString(),
      });
    });

    // Active media change
    socket.on('media:active', async (data: {
      roomId: string;
      activeMedia: any;
      revision: number;
    }) => {
      const { roomId, activeMedia, revision } = data;
      if (!roomId) return;

      if (user?.uid) {
        await RoomService.setActiveMedia(roomId, user.uid, activeMedia, revision);
      }

      io.to(roomId).emit('media:active', {
        activeMedia,
        playbackRevision: revision,
      });
    });

    // Whiteboard stroke
    socket.on('whiteboard:stroke', async (data: {
      roomId: string;
      stroke: any;
    }) => {
      const { roomId, stroke } = data;
      if (!roomId || !stroke) return;

      // Persist in MongoDB
      if (user?.uid) {
        await WhiteboardRepository.saveStroke({
          ...stroke,
          roomId,
          userId: user.uid,
          displayName: user.displayName,
        });
      }

      // Broadcast to room peers
      socket.to(roomId).emit('whiteboard:stroke', stroke);
    });

    // Whiteboard clear
    socket.on('whiteboard:clear', async (data: { roomId: string }) => {
      const { roomId } = data;
      if (!roomId) return;

      await WhiteboardRepository.clearStrokes(roomId);
      io.to(roomId).emit('whiteboard:clear', { roomId });
    });

    // Disconnect
    socket.on('disconnect', async () => {
      if (currentRoomId && user?.uid) {
        await RoomMemberRepository.updatePresence(currentRoomId, user.uid, 'offline', 'offline');
        io.to(currentRoomId).emit('member:left', {
          userId: user.uid,
          timestamp: new Date().toISOString(),
        });
      }
    });
  });

  console.log('⚡ [Socket.IO] Real-time engine initialized with MongoDB event persistence');
  return io;
}

