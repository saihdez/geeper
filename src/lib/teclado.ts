/**
 * true mientras se compone una letra (una tilde con tecla muerta, dictado, japonés): ese Enter la confirma, no manda
 * ni elige. Safari ya no marca `isComposing` en ese Enter, pero sí el código 229. Regla de Astryx (Meta, MIT).
 */
export const componiendo = ({ nativeEvent: e }: { nativeEvent: { isComposing?: boolean; keyCode?: number } }) => !!e.isComposing || e.keyCode === 229;
