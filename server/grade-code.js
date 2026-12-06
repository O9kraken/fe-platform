import { Worker } from "node:worker_threads";
import { HttpError } from "./http.js";

let active=0;
export async function gradeCode(code,cases) {
  if(active>=2) throw new HttpError(429,"Проверка кода занята. Повторите отправку.");
  active++;
  try {
    return await new Promise((resolve,reject)=>{
      const worker=new Worker(new URL("./grade-worker.js",import.meta.url),{
        env:{},execArgv:[],resourceLimits:{maxOldGenerationSizeMb:32,stackSizeMb:2},
      });
      const timeout=setTimeout(()=>{
        void worker.terminate();
        reject(new HttpError(503,"Проверка кода превысила лимит. Повторите отправку."));
      },4500);
      worker.once("error",()=>{
        clearTimeout(timeout);
        reject(new HttpError(503,"Проверка кода временно недоступна."));
      });
      worker.once("message",result=>{
        clearTimeout(timeout);
        void worker.terminate();
        resolve(result);
      });
      worker.once("exit",()=>{
        clearTimeout(timeout);
        reject(new HttpError(503,"Сессия проверки кода завершилась."));
      });
      worker.postMessage({code,cases});
    });
  } finally {active--;}
}
