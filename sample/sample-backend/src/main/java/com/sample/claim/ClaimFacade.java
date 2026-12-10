package com.sample.claim;

@Component
@RequiredArgsConstructor
public class ClaimFacade {

    private final ClaimService claimService;
    private final CodeService codeService;

    public List<Claim> list(ClaimCond cond) {
        return claimService.findClaims(cond);
    }

    public void save(Claim claim) {
        validate(claim);
        claimService.save(claim);
    }

    private void validate(Claim claim) {
        if (!codeService.exists("CLAIM_TYPE", claim.getTypeCd())) {
            throw new IllegalArgumentException("유형 코드가 올바르지 않습니다.");
        }
    }
}
