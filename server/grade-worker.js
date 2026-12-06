import { parentPort } from "node:worker_threads";
import { isDeepStrictEqual } from "node:util";
import { getQuickJS } from "quickjs-emscripten";

const wasm = await getQuickJS();
const safelySerialize = value => JSON.stringify(value).replace(/[\u2028\u2029]/g, character =>
  character === "\u2028" ? "\\u2028" : "\\u2029");

function run(code, test) {
  const runtime = wasm.newRuntime();
  runtime.setMemoryLimit(12 * 1024 * 1024);
  runtime.setMaxStackSize(192 * 1024);
  const deadline=performance.now()+120;
  runtime.setInterruptHandler(()=>performance.now()>deadline);
  const context=runtime.newContext();
  try {
    // Evaluate the source and invoke the function in the guest. Expected values are compared in the host.
    const evaluated=context.evalCode(`${code}\n;JSON.stringify(solution(...${safelySerialize(test.args)}));`);
    if (evaluated.error) {
      evaluated.error.dispose();
      return false;
    }
    try {
      const actual=context.getString(evaluated.value);
      return actual.length<=10_000 && isDeepStrictEqual(JSON.parse(actual),test.expected);
    } finally { evaluated.value.dispose(); }
  } catch { return false; }
  finally {
    context.dispose();
    runtime.dispose();
  }
}

parentPort.once("message", ({code,cases})=>{
  parentPort.postMessage({passed:cases.filter(test=>run(code,test)).length,total:cases.length});
});
