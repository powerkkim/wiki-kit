package com.sample.claim;

@Service
@RequiredArgsConstructor
public class ClaimServiceImpl implements ClaimService {

    private final ClaimMapper claimMapper;
    private final ClaimStatMapper claimStatMapper;

    @Override
    public List<Claim> findClaims(ClaimCond cond) {
        return claimMapper.selectClaims(cond);
    }

    @Override
    public Claim findOne(String id) {
        return claimMapper.selectOne(id);
    }

    @Override
    @Transactional
    public void save(Claim claim) {
        claimMapper.upsertClaim(claim);
        writeHistory(claim, "SAVE");
    }

    @Override
    @Transactional
    public void approve(String id) {
        claimMapper.updateStatus(id, "APPROVED");
        Claim claim = claimMapper.selectOne(id);
        writeHistory(claim, "APPROVE");
    }

    @Override
    public void remove(String id) {
        claimMapper.deleteClaim(id);
    }

    @Override
    public Map<String, Object> summary() {
        return claimStatMapper.summary();
    }

    private void writeHistory(Claim claim, String action) {
        claimMapper.insertHist(claim.getId(), action);
    }
}
