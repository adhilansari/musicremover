export const environment = {
  production: false,
  isDesktop: false,
  /**
   * Default backend API URL.
   * Can be overridden at runtime via localStorage key 'purestem_backend_url'
   * or through the in-app Backend Settings dialog.
   */
  apiUrl: 'http://127.0.0.1:8000',
  desktopReleaseUrl: 'https://github.com/adhilansari/musicremover/releases/latest/download/PureStem-Setup-win64.exe',
  desktopReleasesPageUrl: 'https://github.com/adhilansari/musicremover/releases'
};
