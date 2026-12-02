import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Room,
  RoomEvent,
  ConnectionState,
  Track,
  RemoteTrack,
  RemoteTrackPublication,
  RemoteParticipant,
  LocalParticipant,
} from 'livekit-client';
import { RoomAuthUser as FirebaseUser } from '../lib/firebase';

export interface ParticipantMediaState {
  identity: string;
  displayName: string;
  isLocal: boolean;
  isMicOn: boolean;
  isCamOn: boolean;
  isScreenSharing: boolean;
  videoTrack: Track | null;
  audioTrack: Track | null;
  screenShareTrack: Track | null;
  screenShareAudioTrack: Track | null;
}

export interface UseLiveKitRoomParams {
  roomId: string | null;
  user: FirebaseUser | null;
  displayName?: string | null;
  initialMicOn?: boolean;
  initialCamOn?: boolean;
}

export interface UseLiveKitRoomReturn {
  connectionState: ConnectionState;
  isConfigured: boolean;
  configurationError: string | null;
  deviceError: string | null;
  participants: ParticipantMediaState[];
  localMicOn: boolean;
  localCamOn: boolean;
  localScreenShareOn: boolean;
  toggleMicrophone: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  reconnect: () => Promise<void>;
  setDeviceError: (err: string | null) => void;
}

export function useLiveKitRoom({
  roomId,
  user,
  displayName,
  initialMicOn = false,
  initialCamOn = false,
}: UseLiveKitRoomParams): UseLiveKitRoomReturn {
  const roomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);

  const connectionSessionIdRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [isConfigured, setIsConfigured] = useState<boolean>(true);
  const [configurationError, setConfigurationError] = useState<string | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  const [participants, setParticipants] = useState<ParticipantMediaState[]>([]);
  const [localMicOn, setLocalMicOn] = useState<boolean>(initialMicOn);
  const [localCamOn, setLocalCamOn] = useState<boolean>(initialCamOn);
  const [localScreenShareOn, setLocalScreenShareOn] = useState<boolean>(false);

  const displayNameRef = useRef<string | null | undefined>(displayName);
  const userRef = useRef<FirebaseUser | null>(user);

  useEffect(() => {
    displayNameRef.current = displayName;
    userRef.current = user;
  }, [displayName, user]);

  // Helper to extract clean participant list from LiveKit Room instance
  const updateParticipantList = useCallback((room: Room) => {
    if (!isMountedRef.current) return;
    const list: ParticipantMediaState[] = [];

    // 1. Local Participant
    if (room.localParticipant) {
      const local = room.localParticipant;
      const camPub = local.getTrackPublication(Track.Source.Camera);
      const micPub = local.getTrackPublication(Track.Source.Microphone);
      const screenPub = local.getTrackPublication(Track.Source.ScreenShare);
      const screenAudioPub = local.getTrackPublication(Track.Source.ScreenShareAudio);

      const isScreenSharing = local.isScreenShareEnabled;

      list.push({
        identity: local.identity,
        displayName: local.name || displayNameRef.current || local.identity,
        isLocal: true,
        isMicOn: local.isMicrophoneEnabled,
        isCamOn: local.isCameraEnabled,
        isScreenSharing,
        videoTrack: camPub?.track || camPub?.videoTrack || null,
        audioTrack: micPub?.track || micPub?.audioTrack || null,
        screenShareTrack: screenPub?.track || screenPub?.videoTrack || null,
        screenShareAudioTrack: screenAudioPub?.track || screenAudioPub?.audioTrack || null,
      });

      setLocalMicOn(local.isMicrophoneEnabled);
      setLocalCamOn(local.isCameraEnabled);
      setLocalScreenShareOn(isScreenSharing);

      // Attach native onended listener to local screen share track if present
      const mediaStreamTrack = screenPub?.track?.mediaStreamTrack;
      if (mediaStreamTrack) {
        mediaStreamTrack.onended = async () => {
          try {
            if (room.localParticipant.isScreenShareEnabled) {
              await room.localParticipant.setScreenShareEnabled(false);
            }
          } catch (e) {
            console.warn('Native screen share track ended cleanup:', e);
          }
          if (isMountedRef.current) {
            setLocalScreenShareOn(false);
            updateParticipantList(room);
          }
        };
      }
    }

    // 2. Remote Participants
    room.remoteParticipants.forEach((remote: RemoteParticipant) => {
      const camPub = remote.getTrackPublication(Track.Source.Camera);
      const micPub = remote.getTrackPublication(Track.Source.Microphone);
      const screenPub = remote.getTrackPublication(Track.Source.ScreenShare);
      const screenAudioPub = remote.getTrackPublication(Track.Source.ScreenShareAudio);

      const isScreenSharing = remote.isScreenShareEnabled || !!(screenPub && !screenPub.isMuted && screenPub.track);

      list.push({
        identity: remote.identity,
        displayName: remote.name || remote.identity,
        isLocal: false,
        isMicOn: remote.isMicrophoneEnabled,
        isCamOn: remote.isCameraEnabled,
        isScreenSharing,
        videoTrack: camPub?.track || camPub?.videoTrack || null,
        audioTrack: micPub?.track || micPub?.audioTrack || null,
        screenShareTrack: screenPub?.track || screenPub?.videoTrack || null,
        screenShareAudioTrack: screenAudioPub?.track || screenAudioPub?.audioTrack || null,
      });
    });

    setParticipants(list);
  }, []);

  // Connect to LiveKit SFU using authenticated Firebase ID Token
  const connectToRoom = useCallback(async () => {
    const sessId = ++connectionSessionIdRef.current;

    const currentRoomId = roomId;
    const currentUser = userRef.current;
    const currentDisplayName = displayNameRef.current;

    if (!currentRoomId) {
      if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
        setConnectionState(ConnectionState.Disconnected);
      }
      return;
    }

    if (!currentUser) {
      if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
        setConnectionState(ConnectionState.Disconnected);
        setIsConfigured(true);
        setConfigurationError('Sign in with a user account to enable voice and camera media.');
      }
      return;
    }

    if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
      setConnectionState(ConnectionState.Connecting);
      setConfigurationError(null);
      setDeviceError(null);
    }

    // Cleanly tear down any active room before starting a new one
    if (roomRef.current) {
      const oldRoom = roomRef.current;
      roomRef.current = null;
      try {
        oldRoom.removeAllListeners();
        await oldRoom.disconnect();
      } catch (e) {
        console.warn('Error disconnecting previous room:', e);
      }
    }

    if (!isMountedRef.current || sessId !== connectionSessionIdRef.current) {
      return;
    }

    try {
      // 1. Get Firebase ID token from authenticated session
      const idToken = await currentUser.getIdToken();

      if (!isMountedRef.current || sessId !== connectionSessionIdRef.current) {
        return;
      }

      // 2. Request LiveKit Token from Backend (Authenticated)
      const res = await fetch('/api/livekit/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          roomId: currentRoomId,
          displayName: currentDisplayName || currentUser.displayName || 'Room Member',
        }),
      });

      if (!isMountedRef.current || sessId !== connectionSessionIdRef.current) {
        return;
      }

      const data = await res.json();

      if (!isMountedRef.current || sessId !== connectionSessionIdRef.current) {
        return;
      }

      if (!res.ok || !data.configured) {
        setIsConfigured(data.configured !== false);
        setConfigurationError(data.error || 'Failed to authorize media room connection.');
        setConnectionState(ConnectionState.Disconnected);
        return;
      }

      setIsConfigured(true);

      // 3. Instantiate LiveKit Room with bounded reconnect policy and explicit timeouts
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        disconnectOnPageLeave: true,
        reconnectPolicy: {
          nextRetryDelayInMs: (context) => {
            // Stop automatic retry loop after 2 attempts if server is unreachable
            if (context.retryCount >= 2) return null;
            return 1500 * Math.pow(1.5, context.retryCount);
          },
        },
      });
      roomRef.current = room;

      // Ensure a container exists for attaching remote audio tracks
      if (!audioContainerRef.current) {
        const div = document.createElement('div');
        div.id = 'livekit_audio_container';
        div.style.display = 'none';
        document.body.appendChild(div);
        audioContainerRef.current = div;
      }

      // 4. Register Event Listeners with mount & room instance checks
      room.on(RoomEvent.ConnectionStateChanged, (state: ConnectionState) => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        setConnectionState(state);
      });

      room.on(RoomEvent.Reconnecting, () => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        setConnectionState(ConnectionState.Reconnecting);
      });

      room.on(RoomEvent.Reconnected, () => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        setConnectionState(ConnectionState.Connected);
        setConfigurationError(null);
        updateParticipantList(room);
      });

      room.on(RoomEvent.Disconnected, (reason) => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        setConnectionState(ConnectionState.Disconnected);
        if (reason) {
          console.warn('LiveKit room disconnected:', reason);
        }
        updateParticipantList(room);
      });

      const handleParticipantChange = () => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        updateParticipantList(room);
      };

      room.on(RoomEvent.ParticipantConnected, handleParticipantChange);
      room.on(RoomEvent.ParticipantDisconnected, handleParticipantChange);
      room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        if (track.kind === Track.Kind.Audio && audioContainerRef.current) {
          try {
            const element = track.attach();
            audioContainerRef.current.appendChild(element);
          } catch (attachErr) {
            console.warn('Track attach warning:', attachErr);
          }
        }
        handleParticipantChange();
      });

      room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        try {
          track.detach().forEach((el) => el.remove());
        } catch (_) {}
        handleParticipantChange();
      });

      room.on(RoomEvent.TrackMuted, handleParticipantChange);
      room.on(RoomEvent.TrackUnmuted, handleParticipantChange);
      room.on(RoomEvent.TrackPublished, handleParticipantChange);
      room.on(RoomEvent.TrackUnpublished, handleParticipantChange);
      room.on(RoomEvent.LocalTrackPublished, handleParticipantChange);
      room.on(RoomEvent.LocalTrackUnpublished, handleParticipantChange);
      
      room.on(RoomEvent.TrackSubscriptionFailed, (trackSid: string, participant: RemoteParticipant, reason?: any) => {
        console.warn('LiveKit track subscription failed:', trackSid, participant, reason);
        handleParticipantChange();
      });

      room.on(RoomEvent.MediaDevicesError, (error: Error) => {
        if (!isMountedRef.current || roomRef.current !== room) return;
        console.warn('LiveKit media device status:', error?.message || error);
        const isPermission = error?.name === 'NotAllowedError' || error?.message?.toLowerCase().includes('permission') || error?.message?.toLowerCase().includes('denied');
        setDeviceError(isPermission ? 'Media permission denied. Please enable camera/microphone permissions in your browser.' : `Device: ${error?.message || 'Hardware unavailable'}`);
        handleParticipantChange();
      });

      // 5. Connect to LiveKit SFU with timeout and fallback protection
      try {
        await room.connect(data.url, data.token, {
          autoSubscribe: true,
          maxRetries: 1,
          peerConnectionTimeout: 8000,
          websocketTimeout: 8000,
        });
      } catch (connectErr: any) {
        console.warn('LiveKit SFU connection error (server may be unreachable or offline):', connectErr?.message || connectErr);
        if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
          setConnectionState(ConnectionState.Disconnected);
          setConfigurationError('Voice & video SFU server is currently unreachable. Live camera/mic features are temporarily offline.');
          setIsConfigured(false);
        }
        try {
          room.removeAllListeners();
          await room.disconnect();
        } catch (_) {}
        if (roomRef.current === room) {
          roomRef.current = null;
        }
        return;
      }

      if (!isMountedRef.current || sessId !== connectionSessionIdRef.current) {
        room.removeAllListeners();
        room.disconnect().catch(console.warn);
        return;
      }

      updateParticipantList(room);

      // 6. Apply Initial Media Publication
      if (initialMicOn) {
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch (err: any) {
          console.warn('Microphone permission denied or unavailable on join:', err);
          if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
            setLocalMicOn(false);
          }
        }
      }

      if (initialCamOn) {
        try {
          await room.localParticipant.setCameraEnabled(true);
        } catch (err: any) {
          console.warn('Camera permission denied or unavailable on join:', err);
          if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
            setLocalCamOn(false);
          }
        }
      }

      if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
        updateParticipantList(room);
      }
    } catch (err: any) {
      console.warn('Failed to connect to LiveKit room:', err?.message || err);
      if (isMountedRef.current && sessId === connectionSessionIdRef.current) {
        setConnectionState(ConnectionState.Disconnected);
        setConfigurationError(err.message || 'Failed to connect to real-time media room.');
      }
    }
  }, [roomId, initialMicOn, initialCamOn, updateParticipantList]);

  const userUid = user?.uid;

  useEffect(() => {
    connectToRoom();

    return () => {
      if (roomRef.current) {
        const oldRoom = roomRef.current;
        roomRef.current = null;
        oldRoom.removeAllListeners();
        oldRoom.disconnect().catch((err) => {
          console.warn('Error during room disconnect cleanup:', err);
        });
      }
      if (audioContainerRef.current) {
        audioContainerRef.current.remove();
        audioContainerRef.current = null;
      }
    };
  }, [roomId, userUid, connectToRoom]);

  // Toggle Microphone
  const toggleMicrophone = useCallback(async () => {
    setDeviceError(null);
    const room = roomRef.current;
    if (!room || room.state !== ConnectionState.Connected) {
      if (isMountedRef.current) {
        setLocalMicOn(prev => !prev);
      }
      return;
    }
    try {
      const nextState = !room.localParticipant.isMicrophoneEnabled;
      await room.localParticipant.setMicrophoneEnabled(nextState);
      if (isMountedRef.current) {
        setLocalMicOn(nextState);
        updateParticipantList(room);
      }
    } catch (err: any) {
      console.warn('Microphone toggle status:', err?.message || err);
      if (isMountedRef.current) {
        const isDenied = err?.name === 'NotAllowedError' || err?.message?.toLowerCase().includes('permission') || err?.message?.toLowerCase().includes('denied');
        setDeviceError(isDenied 
          ? 'Microphone permission denied. Allow microphone access in your browser.' 
          : (err?.message || 'Microphone unavailable or publish error.'));
        setLocalMicOn(false);
      }
    }
  }, [updateParticipantList]);

  // Toggle Camera
  const toggleCamera = useCallback(async () => {
    setDeviceError(null);
    const room = roomRef.current;
    if (!room || room.state !== ConnectionState.Connected) {
      if (isMountedRef.current) {
        setLocalCamOn(prev => !prev);
      }
      return;
    }
    try {
      const nextState = !room.localParticipant.isCameraEnabled;
      await room.localParticipant.setCameraEnabled(nextState);
      if (isMountedRef.current) {
        setLocalCamOn(nextState);
        updateParticipantList(room);
      }
    } catch (err: any) {
      console.warn('Camera toggle status:', err?.message || err);
      if (isMountedRef.current) {
        const isDenied = err?.name === 'NotAllowedError' || err?.message?.toLowerCase().includes('permission') || err?.message?.toLowerCase().includes('denied');
        setDeviceError(isDenied 
          ? 'Camera permission denied. Allow camera access in your browser.' 
          : (err?.message || 'Camera unavailable or publish error.'));
        setLocalCamOn(false);
      }
    }
  }, [updateParticipantList]);

  // Toggle Screen Share
  const toggleScreenShare = useCallback(async () => {
    setDeviceError(null);
    const room = roomRef.current;
    if (!room || room.state !== ConnectionState.Connected) {
      if (isMountedRef.current) {
        setDeviceError('Cannot toggle screen share: Not connected to room session.');
      }
      return;
    }

    if (!user) {
      if (isMountedRef.current) {
        setDeviceError('Sign in with a user account to share your screen.');
      }
      return;
    }

    try {
      const currentlySharing = room.localParticipant.isScreenShareEnabled;
      const nextState = !currentlySharing;

      if (nextState) {
        // Enable screen share with audio option if supported by browser/platform
        await room.localParticipant.setScreenShareEnabled(true, {
          audio: true,
        });

        if (!isMountedRef.current) return;

        // Attach native track.onended listener for browser's native "Stop sharing" bar
        const screenPub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
        const mediaStreamTrack = screenPub?.track?.mediaStreamTrack;
        if (mediaStreamTrack) {
          mediaStreamTrack.onended = async () => {
            try {
              if (room.localParticipant.isScreenShareEnabled) {
                await room.localParticipant.setScreenShareEnabled(false);
              }
            } catch (err) {
              console.warn('Screen share native ended error:', err);
            }
            if (isMountedRef.current) {
              setLocalScreenShareOn(false);
              updateParticipantList(room);
            }
          };
        }

        if (isMountedRef.current) {
          setLocalScreenShareOn(true);
        }
      } else {
        await room.localParticipant.setScreenShareEnabled(false);
        if (isMountedRef.current) {
          setLocalScreenShareOn(false);
        }
      }
      if (isMountedRef.current) {
        updateParticipantList(room);
      }
    } catch (err: any) {
      console.warn('Screen share toggle action:', err);
      if (isMountedRef.current) {
        // Handle user cancellation vs actual error
        const isCancelled = 
          err?.name === 'NotAllowedError' || 
          err?.name === 'PermissionDeniedError' || 
          err?.message?.toLowerCase().includes('permission') || 
          err?.message?.toLowerCase().includes('denied') || 
          err?.message?.toLowerCase().includes('cancel');

        if (isCancelled) {
          // User cancelled picker or denied permission without fatal error
          setLocalScreenShareOn(false);
        } else {
          setDeviceError(`Screen share error: ${err?.message || 'Failed to share screen'}`);
          setLocalScreenShareOn(false);
        }
        updateParticipantList(room);
      }
    }
  }, [user, updateParticipantList]);

  const reconnect = useCallback(async () => {
    if (roomRef.current) {
      const oldRoom = roomRef.current;
      roomRef.current = null;
      oldRoom.removeAllListeners();
      try {
        await oldRoom.disconnect();
      } catch (err) {
        console.warn('Error disconnecting during reconnect:', err);
      }
    }
    await connectToRoom();
  }, [connectToRoom]);

  return {
    connectionState,
    isConfigured,
    configurationError,
    deviceError,
    participants,
    localMicOn,
    localCamOn,
    localScreenShareOn,
    toggleMicrophone,
    toggleCamera,
    toggleScreenShare,
    reconnect,
    setDeviceError,
  };
}
