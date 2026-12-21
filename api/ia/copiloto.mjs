// @ts-nocheck
import { handlerDe, perguntarCopiloto } from './genai.mjs';

export default handlerDe((entrada) => perguntarCopiloto(entrada), 'Não consegui responder.');
