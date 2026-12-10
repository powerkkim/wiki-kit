package com.sample.claim;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/claims")
public class ClaimController {

    private final ClaimFacade claimFacade;
    private final ClaimService claimService;

    @GetMapping
    public List<Claim> list(ClaimCond cond) {
        return claimFacade.list(cond);
    }

    @GetMapping("/{id}")
    public Claim detail(@PathVariable String id) {
        return claimService.findOne(id);
    }

    @PostMapping("/save")
    public void save(@RequestBody Claim claim) {
        claimFacade.save(claim);
    }

    @PutMapping(ApiPath.CLAIM_APPROVE)
    public void approve(@RequestBody Claim claim) {
        claimService.approve(claim.getId());
    }

    @DeleteMapping("/{id}")
    public void remove(@PathVariable String id) {
        claimService.remove(id);
    }

    @GetMapping("/summary")
    public Map<String, Object> summary() {
        return claimService.summary();
    }
}
