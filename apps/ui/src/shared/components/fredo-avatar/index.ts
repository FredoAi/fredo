export { FredoAvatar } from './FredoAvatar';
export { useAvatarParallax } from './useAvatarParallax';
export type { FredoAvatarProps, FredoAvatarState } from './FredoAvatar';
export { FREDO_AVATAR_STATES, isFredoAvatarState } from './fredoAvatarStates';
export {
  FREDO_AVATAR_STATE_PRIORITY,
  resolveCompanionAvatarState,
} from './fredoAvatarResolver';
export type { AvatarSignals } from './fredoAvatarResolver';
export { TELEPORT_OUT_MS, TELEPORT_IN_MS } from './avatarClips';
export {
  FREDO_AVATAR_ASPECT_PORTRAIT,
  FREDO_AVATAR_ASPECT_SQUARE,
  aspectHeight,
  AVATAR_SEAT,
  AVATAR_HOME_SEAT,
  AVATAR_OVERLAY,
  AVATAR_SM,
  AVATAR_MD,
  AVATAR_SIZE,
  AVATAR_SIZE_ASPECT,
  AVATAR_SEAT_CSS,
  AVATAR_HOME_SEAT_CSS,
  AVATAR_SM_CSS,
  avatarSeatCss,
  avatarSeatForSurface,
  toCssPx,
} from './fredoAvatarSizes';
export type {
  FredoAvatarAspect,
  FredoAvatarBox,
  FredoAvatarSeat,
  FredoAvatarSeatConfig,
  FredoAvatarSize,
} from './fredoAvatarSizes';
