import { contextBridge, ipcRenderer } from 'electron';

export type OverlayPreset = 'top-center' | 'top-right' | 'side-panel';
export type OverlayMode = 'island' | 'compact' | 'expanded';

export interface OverlaySettings {
  preset: OverlayPreset;
  mode: OverlayMode;
  opacity: number;
  soundEnabled: boolean;
  autostart: boolean;
}

contextBridge.exposeInMainWorld('aiPulseDesktop', {
  isElectron: true,
  setMode: (mode: OverlayMode) => ipcRenderer.invoke('overlay:set-mode', mode),
  setPreset: (preset: OverlayPreset) => ipcRenderer.invoke('overlay:set-preset', preset),
  setOpacity: (opacity: number) => ipcRenderer.invoke('overlay:set-opacity', opacity),
  toggleVisible: () => ipcRenderer.invoke('overlay:toggle-visible'),
  focusProject: (payload: { workspacePath?: string; deepLink?: string; name?: string }) =>
    ipcRenderer.invoke('overlay:focus-project', payload) as Promise<{ ok: boolean; label: string }>,
  notify: (payload: { title: string; body: string; sound?: boolean; urgency?: string }) =>
    ipcRenderer.invoke('overlay:notify', payload),
  getSettings: () => ipcRenderer.invoke('overlay:get-settings'),
  setSoundEnabled: (enabled: boolean) => ipcRenderer.invoke('overlay:set-sound', enabled),
  setAutostart: (enabled: boolean) => ipcRenderer.invoke('overlay:set-autostart', enabled),
  onSettingsChanged: (cb: (settings: OverlaySettings) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: OverlaySettings) => cb(data);
    ipcRenderer.on('overlay:settings-changed', listener);
    return () => ipcRenderer.removeListener('overlay:settings-changed', listener);
  },
});
