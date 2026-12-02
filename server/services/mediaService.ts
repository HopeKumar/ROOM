import { MediaItemRepository } from '../repositories/mediaItemRepository';
import { MediaShareRepository } from '../repositories/mediaShareRepository';
import { RoomRepository } from '../repositories/roomRepository';
import { RoomMemberRepository } from '../repositories/roomMemberRepository';
import { AuditLogRepository } from '../repositories/auditLogRepository';
import { IMediaItem } from '../models/MediaItem';

export interface MediaAuthResult {
  authorized: boolean;
  status: number;
  error?: string;
  mediaDoc?: IMediaItem;
  storagePath?: string;
  sourceType?: 'owner' | 'room-share';
  mediaOwnerUid?: string;
}

export class MediaService {
  static async authorizeMediaAccess(params: {
    authenticatedUid: string;
    mediaId: string;
    roomIdHint?: string;
  }): Promise<MediaAuthResult> {
    const { authenticatedUid, mediaId, roomIdHint } = params;

    if (!authenticatedUid || !mediaId) {
      return { authorized: false, status: 400, error: 'Missing authenticated UID or mediaId' };
    }

    if (!/^[a-zA-Z0-9_-]+$/.test(mediaId)) {
      return { authorized: false, status: 400, error: 'Invalid mediaId parameter format' };
    }

    // Step 1: Check if caller is owner of the media
    const mediaDoc = await MediaItemRepository.findById(mediaId);

    if (mediaDoc && mediaDoc.ownerId === authenticatedUid) {
      if (mediaDoc.processingStatus !== 'ready') {
        return { authorized: false, status: 403, error: 'Media is not ready for streaming' };
      }
      return {
        authorized: true,
        status: 200,
        mediaDoc,
        storagePath: mediaDoc.storagePath,
        sourceType: 'owner',
        mediaOwnerUid: authenticatedUid,
      };
    }

    // Step 2: Room-share authorization
    if (roomIdHint) {
      const room = await RoomRepository.findById(roomIdHint);
      if (!room) {
        return { authorized: false, status: 404, error: 'Room hint does not exist' };
      }

      // Verify caller is room member or owner
      const isRoomOwner = room.ownerId === authenticatedUid;
      const membership = await RoomMemberRepository.findMembership(room._id.toString(), authenticatedUid);
      if (!isRoomOwner && !membership) {
        return { authorized: false, status: 403, error: 'Caller is not a member of the hint room' };
      }

      // Verify active media share
      const share = await MediaShareRepository.findActiveShare(room._id.toString(), mediaId);
      if (!share) {
        return { authorized: false, status: 403, error: 'Media is not actively shared with this room' };
      }

      const sharedMedia = await MediaItemRepository.findById(mediaId);
      if (!sharedMedia) {
        return { authorized: false, status: 404, error: 'Shared media record not found' };
      }

      if (sharedMedia.processingStatus !== 'ready') {
        return { authorized: false, status: 403, error: 'Shared media is not ready for streaming' };
      }

      return {
        authorized: true,
        status: 200,
        mediaDoc: sharedMedia,
        storagePath: sharedMedia.storagePath,
        sourceType: 'room-share',
        mediaOwnerUid: sharedMedia.ownerId,
      };
    }

    return { authorized: false, status: 403, error: 'Unauthorized access to media item' };
  }

  static async shareToRoom(params: {
    roomId: string;
    mediaId: string;
    authenticatedUid: string;
  }): Promise<{ success: boolean; error?: string }> {
    const { roomId, mediaId, authenticatedUid } = params;

    const media = await MediaItemRepository.findById(mediaId);
    if (!media) {
      return { success: false, error: 'Media not found' };
    }

    if (media.ownerId !== authenticatedUid) {
      return { success: false, error: 'Only the media owner can share this media' };
    }

    const room = await RoomRepository.findById(roomId);
    if (!room) {
      return { success: false, error: 'Room not found' };
    }

    await MediaShareRepository.shareToRoom({
      roomId: room._id.toString(),
      mediaId,
      ownerId: media.ownerId,
      sharedBy: authenticatedUid,
    });

    await AuditLogRepository.log({
      userId: authenticatedUid,
      action: 'MEDIA_SHARE_ROOM',
      collectionName: 'mediaShares',
      documentId: mediaId,
      details: { roomId: room._id.toString() },
    });

    return { success: true };
  }

  static async unshareFromRoom(params: {
    roomId: string;
    mediaId: string;
    authenticatedUid: string;
  }): Promise<{ success: boolean; error?: string }> {
    const { roomId, mediaId, authenticatedUid } = params;

    const share = await MediaShareRepository.findActiveShare(roomId, mediaId);
    if (!share) {
      return { success: false, error: 'Media is not actively shared to this room' };
    }

    const room = await RoomRepository.findById(roomId);
    const isOwner = share.ownerId === authenticatedUid || (room && room.ownerId === authenticatedUid);
    if (!isOwner) {
      return { success: false, error: 'Permission denied: only media owner or room host can revoke share' };
    }

    await MediaShareRepository.revokeShare(roomId, mediaId);

    await AuditLogRepository.log({
      userId: authenticatedUid,
      action: 'MEDIA_REVOKE_ROOM',
      collectionName: 'mediaShares',
      documentId: mediaId,
      details: { roomId },
    });

    return { success: true };
  }
}
