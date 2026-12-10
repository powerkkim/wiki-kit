package com.sample.claim;

public interface ClaimService {
    List<Claim> findClaims(ClaimCond cond);
    Claim findOne(String id);
    void save(Claim claim);
    void approve(String id);
    void remove(String id);
    Map<String, Object> summary();
}
