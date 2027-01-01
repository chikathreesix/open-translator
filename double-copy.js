// Detects Cmd+C+C (Cmd held, C pressed twice) on macOS, like DeepL.
//
// A global shortcut on Cmd+C would swallow the normal copy, and watching keys needs an
// Accessibility permission. Polling the Cmd state and the clipboard change count needs
// neither: two clipboard changes while Cmd stays down mean that copy was pressed twice.

const POLL_INTERVAL_MS = 30;
const DOUBLE_COPY_WINDOW_MS = 500;
const CMD_RECENT_MS = 200;
const BURST_GAP_MS = 60;

// Pure state machine. Call it once per poll; it returns true when the shortcut fires.
function createDoubleCopyDetector() {
  let previous = null; // the last poll: { time, changeCount, cmdHeld }
  let hold = 0; // goes up each time Cmd is pressed
  let lastCmdAt = -Infinity;
  let lastChangeAt = -Infinity;
  let firstCopy = null; // { time, hold }
  let firedHold = null;

  return ({ time, changeCount, cmdHeld }) => {
    const last = previous;
    previous = { time, changeCount, cmdHeld };

    if (cmdHeld) {
      if (!last?.cmdHeld) hold += 1;
      lastCmdAt = time;
    }
    if (!last || changeCount === last.changeCount) return false;

    // One copy can change the count several times. The change happened at some point after
    // the last poll, so measure from there: a late poll then never splits one copy in two.
    const sameBurst = last.time - lastChangeAt < BURST_GAP_MS;
    lastChangeAt = time;
    if (sameBurst) return false;

    if (time - lastCmdAt > CMD_RECENT_MS) {
      firstCopy = null;
      return false;
    }
    // Fire once per hold, so more presses (or key repeat) do nothing until Cmd is released.
    if (hold === firedHold) return false;

    if (firstCopy && firstCopy.hold === hold && time - firstCopy.time <= DOUBLE_COPY_WINDOW_MS) {
      firstCopy = null;
      firedHold = hold;
      return true;
    }
    firstCopy = { time, hold };
    return false;
  };
}

// Returns { read, dispose }, or null when the shortcut is not available here.
function createNativeInput() {
  if (process.platform !== 'darwin') return null;
  try {
    const koffi = require('koffi');
    const coreGraphics = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics');
    koffi.load('/System/Library/Frameworks/AppKit.framework/AppKit');
    const objc = koffi.load('/usr/lib/libobjc.A.dylib');

    const sourceFlags = coreGraphics.func('uint64_t CGEventSourceFlagsState(int32_t)');
    const getClass = objc.func('void* objc_getClass(const char*)');
    const selector = objc.func('void* sel_registerName(const char*)');
    const send = (result, ...args) => objc.func('objc_msgSend', result, ['void*', 'void*', ...args]);
    const sendForPointer = send('void*');
    const sendForLong = send('long');

    const COMBINED_SESSION_STATE = 0;
    const COMMAND_FLAG = 0x100000;
    const pasteboard = sendForPointer(getClass('NSPasteboard'), selector('generalPasteboard'));
    const changeCount = selector('changeCount');

    // Without this, App Nap slows the timer down once the app has no visible window.
    // The option still lets the Mac go to sleep.
    const USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP = 0x00EFFFFF;
    const processInfo = sendForPointer(getClass('NSProcessInfo'), selector('processInfo'));
    const reason = send('void*', 'const char*')(
      getClass('NSString'), selector('stringWithUTF8String:'), 'Watching for Cmd+C+C');
    const activity = sendForPointer(
      send('void*', 'uint64_t', 'void*')(
        processInfo, selector('beginActivityWithOptions:reason:'),
        USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP, reason),
      selector('retain'));

    return {
      read: () => ({
        changeCount: Number(sendForLong(pasteboard, changeCount)),
        cmdHeld: (Number(sourceFlags(COMBINED_SESSION_STATE)) & COMMAND_FLAG) !== 0
      }),
      dispose: () => {
        send('void', 'void*')(processInfo, selector('endActivity:'), activity);
        send('void')(activity, selector('release'));
      }
    };
  } catch (error) {
    console.error('Cmd+C+C is not available:', error);
    return null;
  }
}

// Starts polling and returns a function that stops it, or null when not available.
function watchDoubleCopy(onDoubleCopy, input = module.exports.createNativeInput()) {
  if (!input) return null;

  const detect = createDoubleCopyDetector();
  const timer = setInterval(() => {
    if (detect({ time: performance.now(), ...input.read() })) onDoubleCopy();
  }, POLL_INTERVAL_MS);

  return () => {
    clearInterval(timer);
    input.dispose();
  };
}

module.exports = { createDoubleCopyDetector, createNativeInput, watchDoubleCopy };
