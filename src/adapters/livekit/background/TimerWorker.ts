export const SET_TIMEOUT = 1

export const CLEAR_TIMEOUT = 2

export const TIMEOUT_TICK = 3

const code = `
    var timer;

    onmessage = function(request) {
        switch (request.data.id) {
        case ${String(SET_TIMEOUT)}: {
            timer = setTimeout(() => {
                postMessage({ id: ${String(TIMEOUT_TICK)} });
            }, request.data.timeMs);
            break;
        }
        case ${String(CLEAR_TIMEOUT)}: {
            if (timer) {
                clearTimeout(timer);
            }
            break;
        }
        }
    };
`

export const timerWorkerScript = URL.createObjectURL(
  new Blob([code], { type: 'application/javascript' })
)
