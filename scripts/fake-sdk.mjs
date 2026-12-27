// Browser tests only. The separate simulator suite loads the real Even SDK.
export const AudioInputSource = { Glasses: "glasses", Phone: "phone" };
export const OsEventTypeList = {
  CLICK_EVENT: 0,
  FOREGROUND_ENTER_EVENT: 4,
  LONG_PRESS_EVENT: 9,
  LONG_PRESS_RELEASE_EVENT: 10,
};
export class TextContainerProperty {
  constructor(properties) {
    Object.assign(this, properties);
  }
}
export const CreateStartUpPageContainer = TextContainerProperty;
export const TextContainerUpgrade = TextContainerProperty;
export const ImageContainerProperty = TextContainerProperty;
export const ImageRawDataUpdate = TextContainerProperty;
export async function waitForEvenAppBridge() {
  const data = new Map();
  const fixture = (window.fixture = { controls: [], stopOK: true, data });
  return {
    async createStartUpPageContainer() {
      return 0;
    },
    async textContainerUpgrade() {
      return true;
    },
    async updateImageRawData(frame) {
      fixture.face = frame.imageData;
      return "success";
    },
    async getLocalStorage(key) {
      return data.get(key);
    },
    async setLocalStorage(key, value) {
      data.set(key, value);
      return true;
    },
    onEvenHubEvent(listener) {
      fixture.emit = listener;
    },
    onDeviceStatusChanged(listener) {
      fixture.status = listener;
    },
    async audioControl(open, source) {
      fixture.controls.push([open, source]);
      return open || fixture.stopOK;
    },
  };
}
