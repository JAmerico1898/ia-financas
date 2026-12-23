// Setores da CVM, com as holdings ("Emp. Adm. Part.") unidas às operadoras.
// "regulado" escolhe a versão do prompt "Visão do setor": preço ou concessão definidos por regulador.
export type Setor = { id: string; nome: string; regulado: boolean; cvm: string[]; sugeridas: Record<string, string> };

export const SETORES: Setor[] = [
  { id: "agro", nome: "Agronegócio", regulado: false, cvm: ["Agricultura (Açúcar, Álcool e Cana)"], sugeridas: { "020745": "SLC Agrícola", "020516": "São Martinho", "025496": "Jalles Machado", "025950": "Três Tentos" } },
  { id: "alimentos", nome: "Alimentos e bebidas", regulado: false, cvm: ["Alimentos", "Bebidas e Fumo"], sugeridas: { "020575": "JBS", "020788": "Marfrig", "020931": "Minerva", "020338": "M. Dias Branco" } },
  { id: "varejo", nome: "Comércio e varejo", regulado: false, cvm: ["Comércio (Atacado e Varejo)"], sugeridas: { "022470": "Magazine Luiza", "008133": "Lojas Renner", "025372": "Assaí (Sendas)", "006505": "Casas Bahia" } },
  { id: "construcao", nome: "Construção e incorporação", regulado: false, cvm: ["Construção Civil, Mat. Constr. e Decoração", "Const. Civil, Mat. Const. e Decoração"], sugeridas: { "014460": "Cyrela", "020915": "MRV", "025100": "Cury", "021350": "Direcional" } },
  { id: "educacao", nome: "Educação", regulado: false, cvm: ["Educação"], sugeridas: { "017973": "Cogna", "021016": "Yduqs", "023248": "Ânima", "023221": "Ser Educacional" } },
  { id: "energia", nome: "Energia elétrica", regulado: true, cvm: ["Energia Elétrica"], sugeridas: { "020010": "Equatorial", "015253": "Energisa", "018660": "CPFL Energia", "014311": "Copel" } },
  { id: "farmaceutico", nome: "Farmacêutico e higiene", regulado: false, cvm: ["Farmacêutico e Higiene"], sugeridas: { "019550": "Natura", "021431": "Hypera", "026700": "Eurofarma", "024627": "Blau" } },
  { id: "maquinas", nome: "Máquinas, equipamentos e veículos", regulado: false, cvm: ["Máquinas, Equipamentos, Veículos e Peças", "Máqs., Equip., Veíc. e Peças"], sugeridas: { "005410": "WEG", "008451": "Marcopolo", "014109": "Randoncorp", "011932": "Iochpe-Maxion" } },
  { id: "metalurgia", nome: "Metalurgia e siderurgia", regulado: false, cvm: ["Metalurgia e Siderurgia"], sugeridas: { "003980": "Gerdau", "004030": "CSN", "014320": "Usiminas", "003069": "Ferbasa" } },
  { id: "mineracao", nome: "Mineração", regulado: false, cvm: ["Extração Mineral"], sugeridas: { "004170": "Vale", "025585": "CSN Mineração", "025984": "CBA", "026590": "Aura Almas" } },
  { id: "papel", nome: "Papel, celulose e embalagens", regulado: false, cvm: ["Papel e Celulose", "Embalagens", "Reflorestamento"], sugeridas: { "013986": "Suzano", "012653": "Klabin", "002429": "Irani", "022810": "Eldorado" } },
  { id: "petroleo", nome: "Petróleo e gás", regulado: false, cvm: ["Petróleo e Gás"], sugeridas: { "009512": "Petrobras", "022187": "PRIO", "025291": "Brava Energia", "025780": "PetroReconcavo" } },
  { id: "quimica", nome: "Química e petroquímica", regulado: false, cvm: ["Petroquímicos e Borracha"], sugeridas: { "004820": "Braskem", "011592": "Unipar", "020621": "Fertilizantes Heringer", "011398": "Tronox" } },
  { id: "saneamento", nome: "Saneamento, água e gás", regulado: true, cvm: ["Saneamento, Serv. Água e Gás"], sugeridas: { "014443": "Sabesp", "019445": "Copasa", "018627": "Sanepar", "023396": "Aegea" } },
  { id: "saude", nome: "Serviços de saúde", regulado: false, cvm: ["Serviços Médicos", "Serviços médicos"], sugeridas: { "024821": "Rede D'Or", "024392": "Hapvida", "019623": "Dasa", "021881": "Fleury" } },
  { id: "tecnologia", nome: "Tecnologia da informação", regulado: false, cvm: ["Comunicação e Informática"], sugeridas: { "019992": "Totvs", "024910": "LWSA", "020362": "Positivo", "020028": "Valid" } },
  { id: "telecom", nome: "Telecomunicações", regulado: true, cvm: ["Telecomunicações"], sugeridas: { "017671": "Telefônica Brasil (Vivo)", "027090": "TIM Brasil", "023531": "Claro", "027693": "Brisanet" } },
  { id: "vestuario", nome: "Têxtil, vestuário e calçados", regulado: false, cvm: ["Têxtil e Vestuário"], sugeridas: { "010456": "Alpargatas", "019615": "Grendene", "011762": "Vulcabras", "022349": "Azzas 2154" } },
  { id: "transporte", nome: "Transporte e logística", regulado: false, cvm: ["Serviços Transporte e Logística"], sugeridas: { "018821": "Motiva", "019453": "EcoRodovias", "017450": "Rumo", "017949": "MRS Logística" } },
  { id: "turismo", nome: "Turismo e lazer", regulado: false, cvm: ["Hospedagem e Turismo", "Brinquedos e Lazer"], sugeridas: { "023310": "CVC", "024260": "Smart Fit", "026204": "Bluefit", "009415": "São Paulo Turismo" } },
];

export const setorPorId = (id: string) => SETORES.find((s) => s.id === id);
