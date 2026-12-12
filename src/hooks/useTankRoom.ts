import { useSyncExternalStore } from 'react';
import { RoomSnapshot, tankRoom } from '../room/TankRoomClient';

// Stable references, so React does not resubscribe on every render
const subscribe = (cb: () => void) => tankRoom.subscribe(cb);
const getSnapshot = () => tankRoom.getSnapshot();

/** React view of the live tank room (see TankRoomClient). */
export function useTankRoom(): RoomSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
