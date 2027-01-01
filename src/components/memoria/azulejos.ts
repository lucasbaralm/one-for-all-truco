// The 24 tiles of the "Azulejos" deck, as data: a center, a corner and a tone. They share almost everything, so telling
// two of them apart takes a real look. Azulejo.tsx draws them.

export const CENTERS = ["flor", "estrela", "losango", "trevo"] as const;
export const CORNERS = ["arco", "folha", "degrau"] as const;
export const TONES = ["claro", "escuro"] as const;

export interface AzulejoSpec {
  center: (typeof CENTERS)[number];
  corner: (typeof CORNERS)[number];
  tone: (typeof TONES)[number];
}

export const AZULEJOS: readonly AzulejoSpec[] = CENTERS.flatMap((center) => CORNERS.flatMap((corner) => TONES.map((tone) => ({ center, corner, tone }))));

const CORNER_NAME = { arco: "arcos", folha: "folhas", degrau: "degraus" } as const;

/** For whoever hears the screen: "azulejo claro, flor com arcos". */
export const azulejoName = ({ center, corner, tone }: AzulejoSpec) => `azulejo ${tone}, ${center} com ${CORNER_NAME[corner]}`;
