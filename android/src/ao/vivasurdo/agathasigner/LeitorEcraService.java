package ao.vivasurdo.agathasigner;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

/**
 * Serviço de acessibilidade opcional (opt-in pelo utilizador) que lê:
 *  - Textos/mensagens tocados pelo utilizador (ex.: WhatsApp, browsers);
 *  - Mensagens recentes no WhatsApp / legendas visíveis em leitores de vídeo
 *    quando o overlay está activo e com a escuta de ecrã ligada.
 */
public class LeitorEcraService extends AccessibilityService {

    public static final String ACCAO_TEXTO_ECRA = "ao.vivasurdo.agathasigner.TEXTO_ECRA";
    public static final String EXTRA_TEXTO_ECRA = "texto";
    private static volatile boolean escutaAtiva = false;
    private static volatile LeitorEcraService instancia = null;
    private String ultimoTexto = "";

    public static boolean conectado() {
        return instancia != null;
    }

    public static boolean escutando() {
        return escutaAtiva && instancia != null;
    }

    public static void definirEscuta(boolean ligar) {
        escutaAtiva = ligar;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instancia = this;
    }

    @Override
    public boolean onUnbind(Intent intent) {
        instancia = null;
        escutaAtiva = false;
        return super.onUnbind(intent);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (!escutaAtiva || !ServicoSigner.activo() || event == null) return;
        CharSequence pkgCs = event.getPackageName();
        String pkg = pkgCs == null ? "" : pkgCs.toString();
        if ("ao.vivasurdo.agathasigner".equals(pkg)) return;

        int tipo = event.getEventType();
        String candidato = null;

        if (tipo == AccessibilityEvent.TYPE_VIEW_CLICKED) {
            candidato = extrairTextoNo(event.getSource());
            if ((candidato == null || candidato.length() < 2) && event.getText() != null && !event.getText().isEmpty()) {
                candidato = juntar(event.getText());
            }
        } else if (tipo == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
            boolean ehWhatsapp = pkg.contains("whatsapp");
            boolean ehVideo = pkg.contains("youtube") || pkg.contains("netflix") || pkg.contains("vlc") || pkg.contains("chrome") || pkg.contains("firefox");
            if (!ehWhatsapp && !ehVideo) return;
            if (event.getText() != null && !event.getText().isEmpty()) {
                candidato = juntar(event.getText());
            }
        }

        if (candidato == null) return;
        String limpo = SiteLocal.limparTexto(candidato);
        if (limpo == null || limpo.length() < 2 || limpo.equals(ultimoTexto)) return;
        ultimoTexto = limpo;

        Intent i = new Intent(ACCAO_TEXTO_ECRA);
        i.setPackage(getPackageName());
        i.putExtra(EXTRA_TEXTO_ECRA, limpo);
        sendBroadcast(i);
    }

    @Override
    public void onInterrupt() {}

    private static String extrairTextoNo(AccessibilityNodeInfo node) {
        if (node == null) return null;
        if (node.getText() != null && node.getText().length() > 1) return node.getText().toString();
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo c = node.getChild(i);
            if (c == null) continue;
            String t = extrairTextoNo(c);
            c.recycle();
            if (t != null && t.length() > 1) return t;
        }
        return null;
    }

    private static String juntar(java.util.List<CharSequence> lista) {
        StringBuilder sb = new StringBuilder();
        for (CharSequence cs : lista) {
            if (cs == null) continue;
            String s = cs.toString().trim();
            if (s.length() > 1) {
                if (sb.length() > 0) sb.append(' ');
                sb.append(s);
            }
        }
        return sb.toString();
    }
}
