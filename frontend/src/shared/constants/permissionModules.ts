import type { ModulePermissions } from '../types';

export interface FeatureItem {
  id: string;
  name: string;
  actionKey: keyof ModulePermissions;
}

export interface ModuleSection {
  key: string;
  title: string;
  features: FeatureItem[];
}

export const MODULE_SECTIONS: ModuleSection[] = [
  {
    key: 'dashboard',
    title: 'Visão Geral & Indicadores',
    features: [
      { id: 'dash-view', name: 'Visualizar dashboard e indicadores gerais de estoque', actionKey: 'view' },
      { id: 'dash-export', name: 'Filtrar períodos, métricas e exportar resumos', actionKey: 'create' },
    ],
  },
  {
    key: 'products',
    title: 'Catálogo de Produtos & Estoque',
    features: [
      { id: 'prod-view', name: 'Consultar lista de produtos, SKUs e saldos', actionKey: 'view' },
      { id: 'prod-create', name: 'Cadastrar novos produtos ou novas variações', actionKey: 'create' },
      { id: 'prod-edit', name: 'Editar informações, hashtags e endereçamento de produto', actionKey: 'edit_relocate' },
      { id: 'prod-del', name: 'Excluir produtos ou variações do estoque', actionKey: 'delete' },
    ],
  },
  {
    key: 'invoices',
    title: 'Invoices & Containers (Importação)',
    features: [
      { id: 'inv-view', name: 'Visualizar lista de planilhas e containers importados', actionKey: 'view' },
      { id: 'inv-import', name: 'Importar novas planilhas de container (Excel/CSV)', actionKey: 'create' },
      { id: 'inv-feed', name: 'Conferir itens e alimentar o estoque do sistema', actionKey: 'edit_relocate' },
      { id: 'inv-del', name: 'Excluir ou editar dados de invoices já cadastrados', actionKey: 'delete' },
    ],
  },
  {
    key: 'warehouse',
    title: 'Mapa do Galpão & Realocar Carga',
    features: [
      { id: 'wh-view', name: 'Visualizar mapa das ruas, armários e prateleiras', actionKey: 'view' },
      { id: 'wh-crud', name: 'Cadastrar, editar ou excluir ruas e armários', actionKey: 'create' },
      { id: 'wh-relocate', name: 'Realizar transferência física e realocação de carga', actionKey: 'edit_relocate' },
    ],
  },
  {
    key: 'picking',
    title: 'Bipagem / Picking de Saída',
    features: [
      { id: 'pick-view', name: 'Acessar tela de bipagem e conferência de pedidos', actionKey: 'view' },
      { id: 'pick-scan', name: 'Bipar códigos de barras com leitor e confirmar separação', actionKey: 'scan_picking' },
    ],
  },
  {
    key: 'orders',
    title: 'Gestão de Pedidos (Shopee & Canais)',
    features: [
      { id: 'ord-view', name: 'Consultar fila de pedidos e status de expedição', actionKey: 'view' },
      { id: 'ord-sync', name: 'Sincronizar pedidos e atualizar rastreamento', actionKey: 'create' },
    ],
  },
  {
    key: 'logs',
    title: 'Auditoria & Logs de Segurança',
    features: [
      { id: 'log-view', name: 'Consultar histórico de movimentações e ações de usuários', actionKey: 'view' },
    ],
  },
];

