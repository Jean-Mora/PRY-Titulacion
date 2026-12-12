import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { resetFakeSocket } from './fakeSocket.js';
import { resetInventorySettingsCache } from '../hooks/useInventorySettings.js';

// Ninguna prueba abre una conexión real de Socket.io: se usa el socket falso.
vi.mock('../api/socket.js', () => import('./fakeSocket.js'));

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetFakeSocket();
  resetInventorySettingsCache();
});
