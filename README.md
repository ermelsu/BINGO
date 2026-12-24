# Bingo de Natal

Bingo tradicional de 75 pedras que roda direto no navegador: sorteia o brinde de cada rodada, canta as pedras em voz alta, ajuda a conferir e guarda os ganhadores. O jogo é com cartela de papel; o app só acompanha. Não precisa instalar nada.

## Como colocar no ar (GitHub Pages)

1. Entre no [github.com](https://github.com), clique em **+** e depois em **New repository**.
2. Dê um nome (por exemplo `bingo`), marque **Public** e clique em **Create repository**.
3. Clique em **uploading an existing file**, arraste para lá todos os arquivos e pastas deste projeto e clique em **Commit changes**. O `index.html` precisa ficar na primeira tela do repositório, não dentro de uma pasta.
4. Vá em **Settings > Pages**. Em **Source**, escolha **Deploy from a branch**; em **Branch**, escolha **main** e **/ (root)**. Clique em **Save**.
5. Espere 1 a 2 minutos e recarregue a página: o endereço aparece no alto, parecido com `https://seu-usuario.github.io/bingo/`.

## Como usar no dia

1. Abra o endereço no aparelho de quem vai cantar as pedras (de preferência um notebook ligado na TV).
2. **Pessoas:** escreva um nome por linha, ou pule. Serve só para marcar quem ganhou.
3. **Pacotes:** cole um número em cada pacote de brinde e diga quantos são. O app sorteia só o número, sem mostrar o que tem dentro.
4. **Começar:** toque em **Ouvir** para testar a voz e em **Começar o bingo**. Em **Mais opções** dá para escolher a voz de mulher ou de homem.
5. Em cada rodada: **Sortear o pacote da rodada**, cada pessoa pega uma cartela, **Começar a rodada** e **Próxima pedra**. As cinco pedras anteriores ficam na tela e o painel mostra todas.
6. Quando alguém gritar, toque em **Bingo! Conferir** e em **Tirar foto da cartela**. O app lê os 24 números impressos, mesmo riscados de caneta, e diz se alguma linha fechou. Compare os números lidos com a folha; se algum estiver diferente, toque nele e corrija. Depois toque em **Escolher quem ganhou** e no nome da pessoa.
   - Para a foto sair boa: uma cartela só, aberta e reta, com os 25 quadradinhos aparecendo e sem dedo em cima.
   - Se o app não achar a cartela, arraste os quatro cantos até ela.
   - Sem foto também dá: digite só os números que fecharam e veja na folha se estão alinhados.
7. Alarme falso: **Não fechou, continuar a rodada**. Marcou a pessoa errada: **Foi engano, voltar para a rodada**. Nada se perde.

Vale linha horizontal, vertical ou diagonal; dá para mudar em **Mais opções**.

A foto é lida no próprio aparelho: não é enviada para lugar nenhum nem fica guardada no app.

Tudo fica guardado no aparelho de quem canta. Se a página fechar, é só abrir de novo no mesmo aparelho e navegador: a rodada continua de onde parou.

## Atalhos do teclado

| Tecla | O que faz |
|---|---|
| Espaço | Próxima pedra |
| R | Repete a última pedra |
| C | Conferir uma cartela |
| Z | Desfaz a última pedra |
| A | Liga e desliga o automático |

## Se a internet cair

- Quem já abriu a página uma vez com internet consegue abrir de novo sem ela, no mesmo endereço.
- Plano B: copie a pasta do projeto para o computador e abra o `index.html` com dois cliques. Funciona sem internet.
- O que foi preparado em um endereço ou aparelho não aparece no outro sozinho. Para levar, use **Salvar cópia** e depois **Abrir cópia**, em **Mais opções**.

## Para mudar o app

A versão em uso fica na pasta `v9`. Para publicar uma mudança, copie a pasta para `v10` e troque o número em `index.html` e `sw.js`. Assim ninguém recebe metade de uma versão e metade da outra. As pastas `js`, `css`, `v6`, `v7` e `v8`, `cartela.html` e `imprimir.html` são de versões anteriores e podem ser apagadas depois da festa.

As falas são gravadas com voz sintética e ficam em `v9/voz`. Se o arquivo não chegar, o app usa a voz do próprio aparelho.

A leitura da cartela fica em `v9/js/olho.js` (acha a grade e desentorta) e `v9/js/olho-rede.js` (reconhece os números).
