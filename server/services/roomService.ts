import { RoomRepository } from '../repositories/roomRepository';
import { RoomMemberRepository } from '../repositories/roomMemberRepository';
import { AuditLogRepository } from '../repositories/auditLogRepository';
import { IRoom, IActiveMedia } from '../models/Room';
import { IRoomMember } from '../models/RoomMember';

export class RoomService {
  static generateInviteCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  static async createRoom(params: {
    ownerId: string;
    name: string;
    visibility?: 'public' | 'private';
    theme?: 'amber' | 'blue' | 'classic' | 'warm';
    ownerDisplayName?: string;
    ownerPhotoURL?: string;
  }): Promise<{ room: IRoom; member: IRoomMember }> {
    const { ownerId, name, visibility = 'public', theme = 'amber', ownerDisplayName = 'Host', ownerPhotoURL = '' } = params;

    let inviteCode = this.generateInviteCode();
    let attempts = 0;
    while (attempts < 5) {
      const existing = await RoomRepository.findByInviteCode(inviteCode);
      if (!existing) break;
      inviteCode = this.generateInviteCode();
      attempts++;
    }

    const room = await RoomRepository.create({
      name,
      ownerId,
      ownerDisplayName,
      ownerPhotoURL,
      inviteCode,
      visibility,
      theme,
      isPlaying: false,
      currentTime: 0,
      playbackRevision: 0,
    });

    const member = await RoomMemberRepository.upsertMembership({
      roomId: room._id.toString(),
      userId: ownerId,
      displayName: ownerDisplayName,
      photoURL: ownerPhotoURL,
      role: 'owner',
      presence: 'online',
      status: 'online',
    });

    await AuditLogRepository.log({
      userId: ownerId,
      action: 'ROOM_CREATE',
      collectionName: 'rooms',
      documentId: room._id.toString(),
      details: { name, visibility, inviteCode },
    });

    return { room, member };
  }

  static async getRoom(roomIdOrCode: string): Promise<IRoom | null> {
    return RoomRepository.findById(roomIdOrCode);
  }

  static async joinRoom(params: {
    roomId: string;
    userId: string;
    displayName: string;
    photoURL?: string;
  }): Promise<{ room: IRoom; member: IRoomMember }> {
    const { roomId, userId, displayName, photoURL = '' } = params;

    const room = await RoomRepository.findById(roomId);
    if (!room) {
      throw new Error('Room not found');
    }

    const isOwner = room.ownerId === userId;
    const existingMember = await RoomMemberRepository.findMembership(room._id.toString(), userId);

    if (room.visibility === 'private' && !isOwner && !existingMember) {
      // Must be an existing member or owner to join private room without invite
      throw new Error('This room is private. You need an invitation from the host to join.');
    }

    const member = await RoomMemberRepository.upsertMembership({
      roomId: room._id.toString(),
      userId,
      displayName,
      photoURL,
      role: isOwner ? 'owner' : 'member',
      presence: 'online',
      status: 'online',
    });

    await AuditLogRepository.log({
      userId,
      action: 'ROOM_JOIN',
      collectionName: 'roomMembers',
      documentId: member._id.toString(),
      details: { roomId: room._id.toString() },
    });

    return { room, member };
  }

  static async leaveRoom(roomId: string, userId: string): Promise<void> {
    await RoomMemberRepository.updatePresence(roomId, userId, 'offline', 'offline');
    await AuditLogRepository.log({
      userId,
      action: 'ROOM_LEAVE',
      collectionName: 'roomMembers',
      details: { roomId },
    });
  }

  static async updatePresence(
    roomId: string,
    userId: string,
    presence: 'online' | 'offline',
    status?: 'online' | 'watching' | 'idle' | 'offline'
  ): Promise<IRoomMember | null> {
    return RoomMemberRepository.updatePresence(roomId, userId, presence, status);
  }

  static async updatePlayback(
    roomId: string,
    userId: string,
    isPlaying: boolean,
    currentTime: number,
    revision: number
  ): Promise<IRoom | null> {
    const room = await RoomRepository.findById(roomId);
    if (!room) throw new Error('Room not found');

    const updated = await RoomRepository.updatePlayback(room._id.toString(), isPlaying, currentTime, revision);
    return updated;
  }

  static async setActiveMedia(
    roomId: string,
    userId: string,
    activeMedia: IActiveMedia | null,
    revision: number
  ): Promise<IRoom | null> {
    const room = await RoomRepository.findById(roomId);
    if (!room) throw new Error('Room not found');

    const updated = await RoomRepository.setActiveMedia(room._id.toString(), activeMedia, revision);
    return updated;
  }

  static async findPublicRooms(): Promise<IRoom[]> {
    return RoomRepository.findPublicRooms();
  }

  static async findUserRooms(userId: string): Promise<IRoom[]> {
    const roomIds = await RoomMemberRepository.findUserRoomIds(userId);
    const ownedRooms = await RoomRepository.findByOwnerId(userId);
    const ownedIds = ownedRooms.map((r) => r._id.toString());

    const allIds = Array.from(new Set([...roomIds, ...ownedIds]));
    if (allIds.length === 0) return [];

    const { RoomModel } = await import('../models/Room');
    return RoomModel.find({ _id: { $in: allIds } }).sort({ updatedAt: -1 }).lean();
  }
}

