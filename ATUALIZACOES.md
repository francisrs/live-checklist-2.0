## 5.9 (18/12/2026)
- Voz: preço falado sem o "e" entre reais e centavos ("leite um litro a quatro noventa e nove") agora é reconhecido com quantidade, unidade e preço certos; "unidade" redundante depois da unidade não entra no nome; unidades coladas (1l, 500ml, 5kg) entendidas. Testes locais em tests/parser.test.js.
- Relatório de compras passou a ser só Premium: base vê convite ao tocar em Relatório; landing, Preços, vantagens e FAQ coerentes; gráfico continua só Super Premium, em breve. Novidades 5.9 só após Entendi; versao.json 5.9 e cache despensa-v5.9.

## 5.8 (18/12/2026)
- Menu de três pontinhos sem redundância: saíram "Assinar Premium" e "Premium plano anual" soltos; fica só "Preços", onde a pessoa compara os planos e decide entre "Assinar Premium mensal" e "Assinar Premium anual · R$ 109,99", direto para a assinatura. FAQ/busca coerentes; Novidades 5.8 só após Entendi; versao.json 5.8 e cache despensa-v5.8.

## 5.7 (18/12/2026)
- Premium: sincronização entre aparelhos pela conta (tabelas listas/historico_compras do Supabase, RLS por usuário; plano conferido no servidor despensa-api). Listas por mercado, mercados cadastrados e ativo, histórico e teto de gastos sincronizam; base só local e vê convite Premium ao tentar sincronizar; Acesso de Desenvolvedor ativa Premium para testes.
- Offline primeiro: salva local sem internet e sincroniza ao voltar online; entrar em outro aparelho baixa as listas da conta. Conflito mesclado por item/última alteração com carimbo, mantendo o mais recente e avisando com modal próprio; exclusões e limpezas sincronizam sem ressuscitar, sem apagar login, mercados, plano nem teto. Indicador discreto sincronizado/sincronizando/pendente. Senha e pagamento não sincronizam.
- Premium: alerta de validade das promoções do encarte com botão compacto no mercado (hover na web, toque no APK) mostrando início e fim, sem texto longo no cartão; validade gravada/sincronizada e aviso um dia antes na tela e na barra de notificações do celular.
- Premium anual por R$ 109,99: 12 meses a partir da liberação, sem renovação automática (12 meses de Pix somam R$ 119,88, um mês praticamente grátis); mensal continua até o fim do mês. Opção na tela de assinatura, Preços, landing e FAQ.
- Landing Premium ganha "Suas listas em todos os aparelhos" e "Alerta de validade das promoções"; Novidades 5.7 só após Entendi; FAQ/busca atualizados; versao.json 5.7 e cache despensa-v5.7.

## 5.6 (18/12/2026)
- Nova landing page promo.html (clara, estampa de tomatinhos/ramos, cartões translúcidos flutuantes): hero, funcionalidades, Base Grátis, Premium (Mais Popular) com todas as funcionalidades, Super Premium dourado em largura total "Em breve" com botão desabilitado, Open Graph com icon-512.png; links em usedespensa.vercel.app (Entrar ?entrar=1, Assinar ?plano=premium, APK v5.6).
- App: ?plano=premium abre conta/assinatura com Premium selecionado (deslogado cria conta/entra e cai no pagamento), ?entrar=1 abre login/criação, ?assinar=1 mantido. Sem confirm/alert nativos (modais próprios).
- Premium: compartilhar lista no WhatsApp (formatada por mercado, quantidades, preços unitários, subtotais e total; navigator.share/api.whatsapp.com no celular/APK, web.whatsapp.com no PC, botão Copiar lista; base vê convite Premium).
- Premium: teto de gastos com orçamento máximo e barra junto ao Total geral (verde até 75%, amarelo 76-99%, vermelho 100%+), salvo localmente e mantido ao limpar lista; base vê convite.
- Modal de planos com cartão Super Premium "Em breve" embaixo (menu Preços e vantagens do Premium); premium.html atualizada com WhatsApp, teto, Super e OG.
- Acesso de Desenvolvedor ativa Premium para testes (WhatsApp, teto e PDF liberados).
- Limpar listas/histórico sem apagar login, mercados nem plano; histórico ganhou botão próprio com confirmação em dois toques.
- Novidades 5.6 só marcadas como vistas após o Entendi; FAQ/busca com WhatsApp, teto, Super em breve e landing; versao.json 5.6 e cache despensa-v5.6.

## 5.5 (18/12/2026)
- Base: leitura de encarte limitada a 5 itens por dia no total (PDF, imagem ou print), com aviso de quantos ficaram de fora e convite ao Premium; Premium sem esse teto; foto de produto pela câmera fora da conta.
- Notificação na barra de notificações do celular, com som, quando o plano atualizar ao confirmar pagamento e quando houver atualização do aplicativo (Android).
- Exportar PDF: R$ 1,00 só no base; no Premium incluído, sem custo adicional, exportando direto logado.
- Relatório simples no menu de três pontinhos, também no base e no Premium, sem gráfico (total por mês, por mercado e variação dos itens repetidos); gráfico só no Super Premium, em breve.
- Textos de limites atualizados em Minha conta, Preços, vantagens, landing page e Perguntas Frequentes.

# DESPENSA - Atualizações

Arquivo de acompanhamento das atualizações do aplicativo DESPENSA (antes Compras por Mercado).
Cada nova atualização entra aqui, com a data e os tópicos do que mudou.

## 18/12/2026 - Versão 5.4: foto do produto lida pela internet

- Foto do produto com preço (ícone de câmera) enviada para leitura pelo Gemini via rota /api/ler-produto, igual na base e no Premium.
- Devolve item, quantidade, unidade e preço de todos os produtos visíveis na foto, em revisão editável com marcar/desmarcar antes de adicionar ao mercado escolhido.
- Preço cheio da embalagem, ignorando preço por quilo/litro; erro em português e preenchimento manual mantido.

## 18/12/2026 - Versão 5.3: assinar em qualquer lugar

- "Assinar Premium" direto no menu de três pontinhos, além do submenu Preços, igual no Android, na web e no aplicativo instalado pelo Chrome (PWA).
- Quem toca em assinar deslogado cria a conta ou entra e cai direto na tela de assinatura.
- Link direto ?assinar=1 e botão "Assinar Premium agora" na página de detalhes dos planos.
- Erro de pagamento mostra o motivo informado pelo Mercado Pago.
- Manifest PWA com ícones reais e cache atualizado para não ficar preso na versão velha.

## 18/12/2026 - Versão 5.2: Assinar Premium

- Assinar Premium em Minha conta, pagando no Mercado Pago: Pix R$ 9,99, boleto ou cartão avulso R$ 12,99, liberação automática após aprovação (boleto após compensação).
- Validade até o fim do mês, sem carência e sem renovação automática; tela mostra a data exata antes de pagar.
- Vantagens do Premium na tela de entrar/criar conta e submenu Preços no menu de três pontinhos, comparando Base e Premium.
- Página de detalhes completos premium.html, ligada por "Ver detalhes completos".
- Convite discreto para conhecer o Premium uma vez por semana para quem não é Premium, adiável por 7 dias.
- Perguntas Frequentes novas sobre vantagens, preços, validade, boleto e convite semanal.

## 18/12/2026 - Versão 5.1: minha conta e meu plano

- Entrar / criar conta com nome, e-mail e senha no menu de três pontinhos; a lista continua funcionando sem conta.
- Minha conta mostra o plano conferido no servidor (base, Premium ou Super Premium), validade e limites de leitura de encarte.
- Base e Premium usam o mesmo aplicativo e o mesmo número de versão; o plano é da conta.
- Esqueci minha senha envia e-mail com link para definir senha nova.
- Perguntas Frequentes novas sobre conta, plano e senha.

## 18/12/2026 - Versões 4.5 a 5.0: encarte por print

- Importação por link do Instagram removida por causa dos bloqueios; encarte agora é por PDF, imagem ou print compartilhado direto para o aplicativo.
- Leitura completa da página do encarte, imagem colorida e nítida, vários prints em lote e preço cheio da embalagem.
- Atualização pelo aplicativo consulta mais de um endereço e usa a versão mais nova encontrada.
- Perguntas Frequentes refeitas e completas, adaptadas para print.

## 18/12/2026 - Versão 4.4: comparar mercados e Instagram

- Comparar preços entre mercados, com selo verde no mais barato.
- Importar encarte do Instagram e receber compartilhamento direto do celular.
- Validade das promoções com selo Ofertas até e aviso de vencido.
- Compartilhar só na web; acesso de desenvolvedor verificado no servidor.

## 18/12/2026 - Versão 4.3: validade do encarte e compartilhar

- Alerta com a validade das promoções do encarte, aviso um dia antes, validade no histórico e confirmação se vencida.
- Ícone de compartilhar no topo e ícone/logo por mercado.
- Notificação de nova atualização na barra e limpeza do APK baixado depois de atualizar.

## 18/12/2026 - Versão 4.2: feedback completo no e-mail

- O e-mail de feedback leva assunto, estrelas, opinião e bug preenchidos.

## 18/12/2026 - Versão 4.1: atualização com progresso

- O aplicativo baixa a atualização por conta própria, com progresso na tela e aviso com som para confirmar a instalação, em qualquer celular Android.

## 18/12/2026 - Versão 4.0: feedback corrigido

- Enviar feedback abre o aplicativo de e-mail do celular, sem página de erro.

## 18/12/2026 - Versão 3.9: enviar feedback

- Novo item Enviar feedback no menu, com nota de 1 a 5 estrelas, opinião e relato de bug por e-mail.
- Tópicos do menu sem negrito.

## 18/12/2026 - Versão 3.8: rolagem leve

- Rolagem mais leve, mantendo o visual novo.
- Item sem X, com editar no topo do botão Remover ao deslizar.
- Novo tópico nas Perguntas Frequentes sobre o histórico de compras.
- Tela de Novidades garantida na primeira abertura da versão nova.

## 18/12/2026 - Versão 3.7: visual novo

- Fundo de linho com tomatinhos em ramos e oliveiras nas bordas.
- Menus e cards em cinza translúcido.
- Nome no topo: DesPENSA!

## 18/12/2026 - Versão 3.6: encarte sem repetir leitura

- Encarte já lido abre direto da memória do aparelho, sem gastar outra leitura.
- Unidades e preços do encarte conferem com a lista, incluindo dois preços e promoções.
- Se o limite de leituras for atingido, o aplicativo avisa para aguardar e tentar de novo.

## 18/12/2026 - Versão 3.5: encarte mais leve

- As imagens do encarte são enviadas em preto e branco com mais contraste e em formato mais leve, para a leitura ficar mais rápida.

## 18/12/2026 - Versão 3.4: leitura rápida do encarte

- PDF e imagens do encarte são lidos pela internet em lotes, com produtos, quantidades, unidades e preços na lista de seleção.

## 17/12/2026 - Versão 3.3: PDF ou imagem do encarte

- Botão único Enviar PDF ou imagem do encarte, com leitura da imagem corrigida.

## 17/12/2026 - Versão 3.2: leitura do encarte melhorada

- Leitura do encarte por blocos em alta resolução e uma única opção Importar encarte no menu.

## 17/12/2026 - Versão 3.1: importar encarte

- No menu: importar PDF do encarte ou colar link do encarte do Instagram, selecionar produtos e adicionar com o preço do encarte.

## 17/12/2026 - Versão 3.0

- Ajustes internos e melhorias de estabilidade.

## 17/12/2026 - Versão 2.9: Exportar PDF corrigido

- Exportar PDF funcionando, com avisos visíveis, e remoção do botão de baixar o código da página.

## 17/12/2026 - Versão 2.8: atualização que baixa de verdade

- Verificação pelo versao.json do site, pop-up de atualização ao abrir junto com o de novidades e download direto pelo aplicativo.

## 17/12/2026 - Versão 2.7: aviso de atualização ao abrir

- Ao abrir o aplicativo, verifica atualizações e mostra o pop-up pedindo para atualizar.

## 17/12/2026 - Versão 2.6: correção da verificação de atualização

- Verificação de atualização com tempo limite, sem ficar parada, e caminho direto de reserva.

## 17/12/2026 - Versão 2.5: fundo do logo

- Fundo creme arredondado atrás do logo, como no exemplo aprovado.

## 17/12/2026 - Versão 2.4: logo e ícone novos

- Logo do pote com checklist ao lado do nome DESPENSA e novo ícone do aplicativo.
- Pop-up de Perguntas Frequentes menor, com X bem visível.
- Rodapé "Criado por Francis Helbig · 2026".

## 17/12/2026 - Versão 2.3: atualização pelo próprio aplicativo

- Verificação de versão nova reforçada: ao abrir, ao voltar para o aplicativo e ao recuperar a internet, com novas tentativas automáticas.
- Menu de três pontinhos com "Verificar atualização", mostrando o resultado na hora, e a versão atual visível.
- Botão "Atualizar agora" baixando o arquivo da versão nova pelo próprio aplicativo.

## 17/12/2026 - Versão 2.2: Perguntas Frequentes e menu

- Perguntas Frequentes completas, com todas as funções do aplicativo por tópico e detalhes de como usar, no arquivo `PERGUNTAS-FREQUENTES.md` e dentro do aplicativo, buscáveis pela barra do topo.
- Textos longos de instrução removidos da página; a página ficou só com o essencial.
- Menu de três pontinhos ao lado do nome DESPENSA, com Perguntas Frequentes e Ver atualizações, pronto para novas subcategorias.
- Fundo em verde oliva natural claro, mantendo as imagens de alimentos.

## 17/12/2026 - Versão 2.1: correções

- Alinhamento do cabeçalho dos mercados corrigido: o botão "Marcar p/ voz" não fica mais por cima do selo de itens, em qualquer tamanho de tela e de fonte.
- Correção do download da atualização pelo aplicativo: nome único por versão e progresso visível, sem depender da notificação.
- Fundo novo com textura de linho e detalhes discretos de alimentos, inspirado no Voca.

## 17/12/2026 - Versão 2.0: DESPENSA

- O aplicativo passa a se chamar **DESPENSA**, com o nome em maiúsculas no topo.
- Cores e design novos inspirados no conceito Voca: fundo creme, verde-floresta, marrom cacau, destaques em vermelho-alaranjado, botões arredondados e cartões amplos. Sem categorias e sem score.
- Barra fixa no topo com campo de adicionar item, câmera e microfone.
- Barra de pesquisa "Perguntas frequentes" acima da barra superior, buscando pelo tópico; arquivo `PERGUNTAS-FREQUENTES.md` criado.
- Tocar no nome do mercado expande e contrai os itens daquele mercado.
- Deslizar o item para o lado para remover.
- Item genérico pede escolha de tipo e tamanho em português, e o aplicativo lembra a escolha habitual.
- Câmera fotografa o produto com o preço, lê nome e preço e adiciona com conferência.

## 17/12/2026 - Aplicativo instalável, ícone e arquivos de apresentação

- Ícone novo do aplicativo: checklist com microfone, em vermelho e dourado.
- Arquivo de apresentação (`manifest.webmanifest`) com nome, nome curto e descrição do aplicativo.
- Preparação para instalar pelo Chrome em "Instalar aplicativo", em vez de apenas criar atalho.
- O aplicativo passa a abrir em tela cheia e a guardar a página no aparelho para abrir sem internet.
- Criado este arquivo de atualizações (`ATUALIZACOES.md`).
- Pop-up de novidades ao abrir o aplicativo quando houver atualização nova, com os tópicos do que mudou e botão "Entendi"; também dá para rever as atualizações pelo botão "Ver atualizações" no final da página.
- Aplicativo Android em APK (versão 1.0), com banco de dados interno para listas e histórico e PDF salvo na pasta Downloads, publicado no GitHub Releases para instalar no celular e compartilhar com a família.
- Botão **Instalar APK** na página, baixando sempre a versão mais nova do aplicativo Android.
- Exportar PDF passa a custar R$ 1,00 via Pix, um pagamento por PDF: a tela de pagamento mostra a chave Pix com botão para copiar e o botão "Já paguei, exportar PDF".
- Acesso de desenvolvedor na tela de pagamento, com usuário e senha, para exportar o PDF sem pagar.
- Aviso de atualização: ao abrir, o aplicativo consulta o GitHub e, se houver uma versão mais nova publicada, mostra um pop-up "Atualização disponível" com botão para baixar o APK novo.
- Mais respiro no topo da tela antes do botão "Falar a compra", que estava muito em cima no aplicativo instalado.
- Correção do botão "Atualizar agora" do aviso de atualização: agora ele baixa o APK novo para a pasta Downloads e abre a instalação do Android.
- Dentro do aplicativo já instalado no celular, o botão "Instalar APK" não aparece mais; ele continua visível só na página do navegador, para quem ainda não instalou.
- Voz entende o preço falado no final da frase sem "a" nem "por": "um quilo de farinha quinze reais" entra já com R$ 15,00, e o valor é o total daquela quantidade.
- Botão **Importar PDF**: lê um PDF exportado pelo próprio aplicativo e remonta as listas por mercado, com itens prontos para marcar e desmarcar. No PDF exportado fica escrito que a importação é apenas de PDFs salvos pelo próprio aplicativo Compras por Mercado.

## 17/12/2026 - Histórico de compras e supermercados com check

- Botão **Histórico de compras** no final da página, junto do Exportar PDF.
- Ao exportar o PDF ou limpar as listas, a compra fica guardada no histórico, sem duplicar.
- Cada compra do histórico mostra data, preço de cada item, subtotal de cada mercado e total geral.
- Variação de preço de cada item e do total geral em relação à compra anterior, para acompanhar a inflação.
- "Usar esta compra" traz os itens de volta às listas com os mesmos preços; também dá para trazer um item só e apagar uma compra do histórico.
- Opção de **adicionar supermercado**, com nome completo e palavra curta para falar no microfone.
- Opções de **editar** e **remover supermercado**, com confirmação ao remover.
- Botão de **check** em cada supermercado: o mercado marcado é o ativo e, ao falar no microfone, não precisa dizer o nome do mercado, só item, quantidade e preço.
- Se a frase disser o nome de outro mercado, o nome falado manda.

## 17/12/2026 - Exportar PDF

- Botão **Exportar PDF** no final da página, para guardar os itens antes de limpar as listas.
- PDF com itens separados por mercado, quantidade, preço unitário, total de cada item, marcação do que já está no carrinho, subtotal de cada mercado e total geral.
- Se as listas estiverem vazias, o aplicativo avisa em vez de baixar um PDF vazio.

## 16/12/2026 - Primeira versão no GitHub

- Aplicativo publicado no GitHub Pages: https://francisrs.github.io/live-checklist-2.0/
- Listas separadas dos três mercados: Macro Atacado Krolow, Macro Atacadão do Povão e Super Heling.
- Subtotal de cada mercado e total geral dos três.
- Um botão de microfone que continua ouvindo item após item até dizer "parar".
- Frase no formato: mercado, item, quantidade, unidade e valor. Exemplo: "Krolow, arroz 5 quilos a 6 reais".
- Palavras curtas de voz: Krolow, Aldo (ou "atacadão") e Heling, com apelidos para erros de transcrição.
- Formulário manual recolhido em "Digitar ou corrigir item".
- Listas salvas no navegador do celular.
