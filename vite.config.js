import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
const require=createRequire(import.meta.url)
const paths=[require.resolve('tesseract.js')]
// O worker e o modelo de português ficam no próprio aplicativo, sem CDN.
function assets(){
  return {
    'ocr/worker.js':readFileSync(require.resolve('tesseract.js/dist/worker.min.js')),
    'ocr/core.js':readFileSync(require.resolve('tesseract.js-core/tesseract-core-lstm.wasm.js',{paths})),
    'ocr/por.traineddata':gunzipSync(readFileSync(require.resolve('@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz')))
  }
}
export default {plugins:[{
  name:'norven-offline-ocr',
  generateBundle(){for(const [fileName,source] of Object.entries(assets()))this.emitFile({type:'asset',fileName,source})},
  configureServer(server){
    let local
    server.middlewares.use((req,res,next)=>{
      if(!req.url?.startsWith('/ocr/'))return next()
      local??=assets()
      const key=req.url.slice(1)
      if(!Object.hasOwn(local,key))return next()
      res.setHeader('Content-Type',key.endsWith('.js')?'text/javascript':'application/octet-stream')
      res.end(local[key])
    })
  }
}]}
