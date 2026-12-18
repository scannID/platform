package com.scanny.security;

import com.scanny.entity.RentAccount;
import com.scanny.repository.RentAccountRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Authenticates legacy {@code X-Rent-Access-Key} requests against rent accounts
 * so {@code /api/rent/dashboard/**} can require {@code ROLE_RENT_MANAGER}
 * without staying under {@code /api/public/**}.
 */
@Component
public class RentAccessKeyAuthFilter extends OncePerRequestFilter {

    public static final String ACCESS_KEY_HEADER = "X-Rent-Access-Key";

    private final RentAccountRepository accountRepository;

    public RentAccessKeyAuthFilter(RentAccountRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        if (path == null) {
            return true;
        }
        // Only consider dashboard routes (new + legacy alias) and attachments.
        boolean dashboard = path.startsWith("/api/rent/dashboard")
                || path.startsWith("/api/public/rent/dashboard")
                || path.startsWith("/api/attachments");
        if (!dashboard) {
            return true;
        }
        // Prefer Bearer JWT when already authenticated.
        if (SecurityContextHolder.getContext().getAuthentication() != null
                && SecurityContextHolder.getContext().getAuthentication().isAuthenticated()
                && !(SecurityContextHolder.getContext().getAuthentication().getPrincipal() instanceof String)) {
            return true;
        }
        String auth = request.getHeader("Authorization");
        if (auth != null && auth.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return true; // let oauth2 resource server handle JWT
        }
        String key = request.getHeader(ACCESS_KEY_HEADER);
        return key == null || key.isBlank();
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String key = request.getHeader(ACCESS_KEY_HEADER);
        if (key != null && !key.isBlank()) {
            accountRepository.findByAccessKey(key.trim()).ifPresent(account -> {
                var auth = new UsernamePasswordAuthenticationToken(
                        account,
                        null,
                        List.of(new SimpleGrantedAuthority("ROLE_RENT_MANAGER"))
                );
                auth.setDetails(account.getId());
                SecurityContextHolder.getContext().setAuthentication(auth);
            });
        }
        filterChain.doFilter(request, response);
    }
}
