// @ts-nocheck
import { estruturarDemanda, handlerDe } from './genai.mjs';

export default handlerDe((entrada) => estruturarDemanda(entrada), 'Não consegui estruturar o texto.');
